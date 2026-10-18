import { Response } from 'express'
import { AuthenticatedRequest } from '../middleware/auth'
import multer from 'multer'
import path from 'path'
import fs from 'fs'
import crypto from 'crypto'
import { query } from '../db/pool'

const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads')
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true })
}

// Allowed MIME types for email attachments
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
  'application/x-zip-compressed',
  'application/json',
])

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOADS_DIR)
  },
  filename: (_req, file, cb) => {
    const randomHex = crypto.randomBytes(8).toString('hex')
    const safeExt = path.extname(file.originalname).slice(0, 10).toLowerCase()
    const sanitizedBase = path.basename(file.originalname, safeExt).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40)
    cb(null, `${Date.now()}_${sanitizedBase}_${randomHex}${safeExt}`)
  },
})

export const attachmentUpload = multer({
  storage,
  limits: {
    fileSize: 15 * 1024 * 1024, // 15MB per file
    files: 10, // max 10 attachments
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase()
    const dangerousExts = ['.exe', '.bat', '.cmd', '.sh', '.vbs', '.js', '.msi', '.scr', '.pif']
    if (dangerousExts.includes(ext)) {
      return cb(new Error(`Files with extension ${ext} are not permitted for security reasons.`))
    }
    cb(null, true)
  },
})

/**
 * Handle multipart upload of attachment files.
 * Stores files to disk in `uploads/` and returns metadata.
 */
export async function handleUploadAttachments(req: AuthenticatedRequest, res: Response) {
  try {
    const files = (req as any).files as Express.Multer.File[] | undefined
    if (!files || files.length === 0) {
      return res.status(400).json({ error: 'No files uploaded' })
    }

    const uploaded = files.map((file) => ({
      originalName: file.originalname,
      storedName: file.filename,
      filePath: file.path,
      mimeType: file.mimetype || 'application/octet-stream',
      fileSize: file.size,
    }))

    res.json({
      success: true,
      attachments: uploaded,
      count: uploaded.length,
    })
  } catch (err: any) {
    console.error('[Attachments] Upload error:', err.message)
    res.status(500).json({ error: 'Failed to process attachments', detail: err.message })
  }
}

/**
 * Download an attachment by attachment UUID
 */
export async function downloadAttachment(req: AuthenticatedRequest, res: Response) {
  const { id } = req.params
  const uid = req.user!.uid

  try {
    const rows = await query<{
      id: string
      user_uid: string
      original_name: string
      stored_name: string
      file_path: string
      mime_type: string
      file_size: number
    }>(
      `SELECT * FROM attachments WHERE id = $1 AND user_uid = $2`,
      [id, uid]
    )

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Attachment not found' })
    }

    const att = rows[0]
    const absolutePath = path.isAbsolute(att.file_path)
      ? att.file_path
      : path.resolve(process.cwd(), att.file_path)

    if (!fs.existsSync(absolutePath)) {
      return res.status(404).json({ error: 'File not found on server' })
    }

    res.setHeader('Content-Type', att.mime_type || 'application/octet-stream')
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${encodeURIComponent(att.original_name)}"`
    )
    res.setHeader('Content-Length', String(att.file_size))

    const stream = fs.createReadStream(absolutePath)
    stream.pipe(res)
  } catch (err: any) {
    console.error('[Attachments] Download error:', err.message)
    res.status(500).json({ error: 'Failed to download attachment' })
  }
}

/**
 * Preview an attachment inline (e.g. image or pdf)
 */
export async function previewAttachment(req: AuthenticatedRequest, res: Response) {
  const { id } = req.params
  const uid = req.user!.uid

  try {
    const rows = await query<{
      id: string
      user_uid: string
      original_name: string
      stored_name: string
      file_path: string
      mime_type: string
      file_size: number
    }>(
      `SELECT * FROM attachments WHERE id = $1 AND user_uid = $2`,
      [id, uid]
    )

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Attachment not found' })
    }

    const att = rows[0]
    const absolutePath = path.isAbsolute(att.file_path)
      ? att.file_path
      : path.resolve(process.cwd(), att.file_path)

    if (!fs.existsSync(absolutePath)) {
      return res.status(404).json({ error: 'File not found on server' })
    }

    res.setHeader('Content-Type', att.mime_type || 'application/octet-stream')
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(att.original_name)}"`)
    res.setHeader('Content-Length', String(att.file_size))

    const stream = fs.createReadStream(absolutePath)
    stream.pipe(res)
  } catch (err: any) {
    console.error('[Attachments] Preview error:', err.message)
    res.status(500).json({ error: 'Failed to preview attachment' })
  }
}
