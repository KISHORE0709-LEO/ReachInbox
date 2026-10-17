import { Response } from 'express'
import { AuthenticatedRequest } from '../middleware/auth'
import { query, pool } from '../db/pool'

/** Upsert the Firebase user into our users table */
export async function upsertUser(req: AuthenticatedRequest, res: Response) {
  const u = req.user!
  await query(
    `INSERT INTO users (uid, email, display_name, photo_url)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (uid) DO UPDATE
     SET email = EXCLUDED.email,
         display_name = EXCLUDED.display_name,
         photo_url = EXCLUDED.photo_url,
         updated_at = NOW()`,
    [u.uid, u.email || '', u.name || null, u.picture || null]
  )
  res.json({ uid: u.uid, email: u.email, name: u.name || u.email?.split('@')[0] })
}

/** Get sender profiles for the user */
export async function getSenderProfiles(req: AuthenticatedRequest, res: Response) {
  const profiles = await query(
    `SELECT * FROM sender_profiles WHERE user_uid = $1 ORDER BY is_default DESC, created_at DESC`,
    [req.user!.uid]
  )
  res.json({ profiles })
}

/** Create a sender profile */
export async function createSenderProfile(req: AuthenticatedRequest, res: Response) {
  const { sender_name, sender_email, reply_to, is_default } = req.body
  if (!sender_email || !sender_name) {
    return res.status(400).json({ error: 'sender_name and sender_email are required' })
  }

  const uid = req.user!.uid

  if (is_default) {
    // Clear existing default
    await query(`UPDATE sender_profiles SET is_default = FALSE WHERE user_uid = $1`, [uid])
  }

  const rows = await query(
    `INSERT INTO sender_profiles (user_uid, sender_name, sender_email, reply_to, is_default)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [uid, sender_name, sender_email, reply_to || null, !!is_default]
  )
  res.status(201).json({ profile: rows[0] })
}

/** Delete a sender profile */
export async function deleteSenderProfile(req: AuthenticatedRequest, res: Response) {
  const { id } = req.params
  await query(
    `DELETE FROM sender_profiles WHERE id = $1 AND user_uid = $2`,
    [id, req.user!.uid]
  )
  res.json({ deleted: id })
}
