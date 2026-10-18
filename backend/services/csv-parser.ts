import { parse } from 'csv-parse/sync'

export interface RecipientRow {
  email: string
  first_name?: string
  company?: string
}

export interface ParseResult {
  recipients: RecipientRow[]
  skipped: number
  duplicates: number
  errors: string[]
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

/**
 * Parse a CSV or plain-text buffer into recipient rows.
 * CSV must have an `email` column. `first_name` and `company` are optional.
 * Plain-text (no commas in first line): treats each line as a bare email.
 */
export function parseRecipients(buffer: Buffer, mimeType?: string): ParseResult {
  const raw = buffer.toString('utf-8').trim()
  const errors: string[] = []
  const allRows: RecipientRow[] = []

  // Detect if it looks like CSV (has a header row with commas)
  const firstLine = raw.split('\n')[0] || ''
  const isCSV = firstLine.toLowerCase().includes('email') || firstLine.includes(',')

  if (isCSV) {
    try {
      const records = parse(raw, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
        relax_column_count: true,
      }) as Record<string, string>[]

      for (const record of records) {
        const emailKey = Object.keys(record).find(
          (k) => k.toLowerCase().trim() === 'email'
        )
        if (!emailKey || !record[emailKey]) {
          errors.push(`Row missing email: ${JSON.stringify(record)}`)
          continue
        }
        const email = normalizeEmail(record[emailKey])
        if (!EMAIL_REGEX.test(email)) {
          errors.push(`Invalid email: ${email}`)
          continue
        }

        const firstNameKey = Object.keys(record).find((k) => {
          const clean = k.toLowerCase().replace(/[\s_-]/g, '')
          return clean === 'firstname' || clean === 'name' || clean === 'fullname' || clean === 'recipientname'
        })
        const companyKey = Object.keys(record).find((k) => {
          const clean = k.toLowerCase().replace(/[\s_-]/g, '')
          return clean === 'company' || clean === 'companyname' || clean === 'organization' || clean === 'org'
        })

        allRows.push({
          email,
          first_name: firstNameKey ? record[firstNameKey]?.trim() || undefined : undefined,
          company: companyKey ? record[companyKey]?.trim() || undefined : undefined,
        })
      }
    } catch (err: any) {
      errors.push(`CSV parse error: ${err.message}`)
    }
  } else {
    // Plain text — one email per line
    const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean)
    for (const line of lines) {
      const email = normalizeEmail(line)
      if (!EMAIL_REGEX.test(email)) {
        errors.push(`Invalid email: ${email}`)
        continue
      }
      allRows.push({ email })
    }
  }

  // Deduplicate
  const seen = new Set<string>()
  const deduplicated: RecipientRow[] = []
  let duplicates = 0
  for (const row of allRows) {
    if (seen.has(row.email)) {
      duplicates++
    } else {
      seen.add(row.email)
      deduplicated.push(row)
    }
  }

  return {
    recipients: deduplicated,
    skipped: errors.length,
    duplicates,
    errors: errors.slice(0, 20), // cap error list
  }
}
