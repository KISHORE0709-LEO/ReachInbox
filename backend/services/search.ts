import { Client } from '@elastic/elasticsearch'
import { query } from '../db/pool'
import dotenv from 'dotenv'

dotenv.config({ path: '.env.local' })
dotenv.config()

const ES_URL = process.env.ELASTICSEARCH_URL
const INDEX_NAME = 'reachinbox-campaigns'

let esClient: Client | null = null

if (ES_URL) {
  try {
    esClient = new Client({
      node: ES_URL,
      auth: process.env.ELASTICSEARCH_API_KEY
        ? { apiKey: process.env.ELASTICSEARCH_API_KEY }
        : process.env.ELASTICSEARCH_USERNAME && process.env.ELASTICSEARCH_PASSWORD
        ? {
            username: process.env.ELASTICSEARCH_USERNAME,
            password: process.env.ELASTICSEARCH_PASSWORD,
          }
        : undefined,
    })
    console.log(`[Search] Elasticsearch client configured for ${ES_URL}`)
  } catch (err: any) {
    console.warn('[Search] Failed to initialize Elasticsearch client:', err.message)
    esClient = null
  }
}

/**
 * Initialize Elasticsearch index with proper mappings if connected
 */
export async function initElasticsearch() {
  if (!esClient) return

  try {
    const exists = await esClient.indices.exists({ index: INDEX_NAME })
    if (!exists) {
      await esClient.indices.create({
        index: INDEX_NAME,
        mappings: {
          properties: {
            user_uid: { type: 'keyword' },
            campaign_id: { type: 'keyword' },
            recipient_id: { type: 'keyword' },
            type: { type: 'keyword' }, // 'campaign' | 'recipient'
            subject: { type: 'text' },
            body: { type: 'text' },
            email: { type: 'text', fields: { keyword: { type: 'keyword' } } },
            sender_email: { type: 'keyword' },
            status: { type: 'keyword' },
            created_at: { type: 'date' },
          },
        },
      })
      console.log(`[Search] Created Elasticsearch index: ${INDEX_NAME}`)
    }
  } catch (err: any) {
    console.warn('[Search] Elasticsearch index init warning:', err.message)
  }
}

/**
 * Index a campaign and its recipients
 */
export async function indexCampaign(
  campaign: {
    id: string
    user_uid: string
    subject: string
    body: string
    sender_email?: string
    status: string
    created_at?: string
  },
  recipients?: Array<{
    id: string
    email: string
    status: string
  }>
) {
  if (!esClient) return

  try {
    await esClient.index({
      index: INDEX_NAME,
      id: `camp_${campaign.id}`,
      document: {
        type: 'campaign',
        campaign_id: campaign.id,
        user_uid: campaign.user_uid,
        subject: campaign.subject,
        body: campaign.body,
        sender_email: campaign.sender_email,
        status: campaign.status,
        created_at: campaign.created_at || new Date().toISOString(),
      },
    })

    if (recipients && recipients.length > 0) {
      const operations = recipients.flatMap((r) => [
        { index: { _index: INDEX_NAME, _id: `rec_${r.id}` } },
        {
          type: 'recipient',
          campaign_id: campaign.id,
          recipient_id: r.id,
          user_uid: campaign.user_uid,
          subject: campaign.subject,
          email: r.email,
          status: r.status,
          created_at: new Date().toISOString(),
        },
      ])
      await esClient.bulk({ operations })
    }
  } catch (err: any) {
    console.warn('[Search] Failed to index to Elasticsearch:', err.message)
  }
}

/**
 * Unified search across recipients, subjects, body content, and statuses.
 * Queries Elasticsearch if reachable, falling back to PostgreSQL full-text/ILIKE.
 */
export async function searchAllEntities(userUid: string, q: string) {
  const searchTerm = q.trim()
  if (!searchTerm) return []

  // Try Elasticsearch first if available
  if (esClient) {
    try {
      const result = await esClient.search({
        index: INDEX_NAME,
        query: {
          bool: {
            must: [
              { term: { user_uid: userUid } },
              {
                multi_match: {
                  query: searchTerm,
                  fields: ['subject^3', 'body', 'email^2', 'status', 'sender_email'],
                  fuzziness: 'AUTO',
                },
              },
            ],
          },
        },
        size: 50,
      })

      const hits = result.hits.hits.map((h: any) => ({
        ...h._source,
        score: h._score,
      }))

      if (hits.length > 0) {
        return hits
      }
    } catch (err: any) {
      console.warn('[Search] Elasticsearch search failed, using DB fallback:', err.message)
    }
  }

  // Robust PostgreSQL Fallback
  const pattern = `%${searchTerm}%`
  const rows = await query(
    `SELECT
       c.id AS campaign_id,
       c.subject,
       c.body,
       c.status AS campaign_status,
       c.sender_email,
       c.scheduled_at,
       c.created_at,
       COALESCE(
         json_agg(
           json_build_object('id', r.id, 'email', r.email, 'status', r.status)
         ) FILTER (WHERE r.id IS NOT NULL), '[]'
       ) AS matched_recipients
     FROM campaigns c
     LEFT JOIN recipients r ON r.campaign_id = c.id
       AND (r.email ILIKE $2 OR r.first_name ILIKE $2 OR r.company ILIKE $2)
     WHERE c.user_uid = $1
       AND (
         c.subject ILIKE $2
         OR c.body ILIKE $2
         OR c.status ILIKE $2
         OR r.email ILIKE $2
       )
     GROUP BY c.id
     ORDER BY c.created_at DESC
     LIMIT 50`,
    [userUid, pattern]
  )

  return rows
}
