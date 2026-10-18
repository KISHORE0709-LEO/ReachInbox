import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })
dotenv.config()

import { Client } from '@elastic/elasticsearch'
import { query } from '../db/pool'

const INDEX_NAME = 'reachinbox-campaigns'

let esClient: Client | null = null

export function getEsClient(): Client | null {
  const url = process.env.ELASTICSEARCH_URL
  if (!url) return null

  if (!esClient) {
    try {
      esClient = new Client({
        node: url,
        auth: process.env.ELASTICSEARCH_API_KEY
          ? { apiKey: process.env.ELASTICSEARCH_API_KEY }
          : process.env.ELASTICSEARCH_USERNAME && process.env.ELASTICSEARCH_PASSWORD
          ? {
              username: process.env.ELASTICSEARCH_USERNAME,
              password: process.env.ELASTICSEARCH_PASSWORD,
            }
          : undefined,
      })
      console.log(`[Search] Elasticsearch client connected to ${url}`)
    } catch (err: any) {
      console.warn('[Search] Failed to initialize Elasticsearch client:', err.message)
      esClient = null
    }
  }
  return esClient
}

/**
 * Initialize Elasticsearch index with proper mappings if connected
 */
export async function initElasticsearch() {
  const client = getEsClient()
  if (!client) return

  try {
    const exists = await client.indices.exists({ index: INDEX_NAME })
    if (!exists) {
      await client.indices.create({
        index: INDEX_NAME,
        mappings: {
          properties: {
            user_uid: { type: 'keyword' },
            campaign_id: { type: 'keyword' },
            recipient_id: { type: 'keyword' },
            type: { type: 'keyword' },
            subject: { type: 'text' },
            body: { type: 'text' },
            email: { type: 'text', fields: { keyword: { type: 'keyword' } } },
            sender_email: { type: 'keyword' },
            status: { type: 'keyword' },
            error_message: { type: 'text' },
            created_at: { type: 'date' },
            updated_at: { type: 'date' },
          },
        },
      })
      console.log(`[Search] Created Elasticsearch index: ${INDEX_NAME}`)
    }

    // Auto-sync any existing database records to Elasticsearch
    await syncAllToElasticsearch().catch((e) => {
      console.warn('[Search] Sync on init warning:', e.message)
    })
  } catch (err: any) {
    console.warn('[Search] Elasticsearch index init warning:', err.message)
  }
}

/**
 * Synchronize all PostgreSQL campaigns & recipients to Elasticsearch
 */
export async function syncAllToElasticsearch() {
  const client = getEsClient()
  if (!client) return

  try {
    const campaigns = await query<any>(
      `SELECT id, user_uid, subject, body, sender_email, status, created_at FROM campaigns`
    )
    const recipients = await query<any>(
      `SELECT r.id, r.campaign_id, r.email, r.status, r.error_message, c.user_uid, c.subject, c.body, r.created_at
       FROM recipients r
       JOIN campaigns c ON c.id = r.campaign_id`
    )

    if (campaigns.length === 0 && recipients.length === 0) return

    const operations: any[] = []
    for (const c of campaigns) {
      operations.push({ index: { _index: INDEX_NAME, _id: `camp_${c.id}` } })
      operations.push({
        type: 'campaign',
        campaign_id: c.id,
        user_uid: c.user_uid,
        subject: c.subject,
        body: c.body,
        sender_email: c.sender_email,
        status: c.status,
        created_at: c.created_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
    }
    for (const r of recipients) {
      operations.push({ index: { _index: INDEX_NAME, _id: `rec_${r.id}` } })
      operations.push({
        type: 'recipient',
        recipient_id: r.id,
        campaign_id: r.campaign_id,
        user_uid: r.user_uid,
        subject: r.subject,
        body: r.body,
        email: r.email,
        status: r.status,
        error_message: r.error_message || undefined,
        created_at: r.created_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
    }

    if (operations.length > 0) {
      await client.bulk({ operations })
      await client.indices.refresh({ index: INDEX_NAME })
      console.log(`[Search] Synchronized ${campaigns.length} campaigns and ${recipients.length} recipients to Elasticsearch.`)
    }
  } catch (err: any) {
    console.warn('[Search] Bulk sync to Elasticsearch warning:', err.message)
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
  const client = getEsClient()
  if (!client) return

  try {
    await client.index({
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
        updated_at: new Date().toISOString(),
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
          body: campaign.body,
          email: r.email,
          status: r.status,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ])
      await client.bulk({ operations })
    }
    await client.indices.refresh({ index: INDEX_NAME })
  } catch (err: any) {
    console.warn('[Search] Failed to index to Elasticsearch:', err.message)
  }
}

/**
 * Update recipient delivery status (scheduled -> sent / failed) in Elasticsearch
 */
export async function updateRecipientSearchStatus(recipientId: string, status: string, errorMessage?: string) {
  const client = getEsClient()
  if (!client) return

  try {
    await client.update({
      index: INDEX_NAME,
      id: `rec_${recipientId}`,
      doc: {
        status,
        ...(errorMessage ? { error_message: errorMessage } : {}),
        updated_at: new Date().toISOString(),
      },
      doc_as_upsert: true,
    })
    await client.indices.refresh({ index: INDEX_NAME })
  } catch (err: any) {
    console.warn('[Search] Failed to update recipient status in Elasticsearch:', err.message)
  }
}

/**
 * Update campaign status in Elasticsearch
 */
export async function updateCampaignSearchStatus(campaignId: string, status: string) {
  const client = getEsClient()
  if (!client) return

  try {
    await client.update({
      index: INDEX_NAME,
      id: `camp_${campaignId}`,
      doc: {
        status,
        updated_at: new Date().toISOString(),
      },
      doc_as_upsert: true,
    })
    await client.indices.refresh({ index: INDEX_NAME })
  } catch (err: any) {
    console.warn('[Search] Failed to update campaign status in Elasticsearch:', err.message)
  }
}

/**
 * Unified search across recipients, subjects, body content, and statuses.
 * Queries Elasticsearch if reachable, falling back to PostgreSQL full-text/ILIKE.
 */
export async function searchAllEntities(userUid: string, q: string) {
  const searchTerm = q.trim()
  if (!searchTerm) {
    return { source: 'empty', hits: [], total: 0 }
  }

  const client = getEsClient()

  // Try Elasticsearch first if available
  if (client) {
    try {
      const result = await client.search({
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

      const hits = result.hits.hits.map((h: any) => {
        const src: any = h._source
        return {
          id: src.recipient_id || src.campaign_id,
          type: src.type,
          campaign_id: src.campaign_id,
          recipient_id: src.recipient_id,
          email: src.email || src.sender_email || 'Outreach Campaign',
          recipient: src.email || 'Outreach Campaign',
          subject: src.subject,
          preview: src.body ? src.body.slice(0, 120) : '',
          body: src.body,
          status: src.status,
          time: src.created_at,
          score: h._score,
        }
      })

      if (hits.length > 0) {
        return {
          source: 'elasticsearch',
          hits,
          total: hits.length,
        }
      }
    } catch (err: any) {
      console.warn('[Search] Elasticsearch search failed, using DB fallback:', err.message)
    }
  }

  // Robust PostgreSQL Fallback
  const pattern = `%${searchTerm}%`
  const rows = await query<any>(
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

  const hits = rows.map((r: any) => ({
    id: r.campaign_id,
    type: 'campaign',
    campaign_id: r.campaign_id,
    recipient_id: null,
    email: r.sender_email || 'Campaign',
    recipient: r.sender_email || 'Campaign',
    subject: r.subject,
    preview: r.body ? r.body.slice(0, 120) : '',
    body: r.body,
    status: r.campaign_status,
    time: r.created_at,
    score: 1.0,
    matched_recipients: r.matched_recipients,
  }))

  return {
    source: 'postgres',
    hits,
    total: hits.length,
  }
}
