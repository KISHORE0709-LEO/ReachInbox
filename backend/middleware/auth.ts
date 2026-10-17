import { Request, Response, NextFunction } from 'express'
import { verifyFirebaseIdToken, DecodedIdToken } from '../../lib/firebase-admin'

export interface AuthenticatedRequest extends Request {
  user?: DecodedIdToken
}

export async function authenticateFirebaseToken(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Missing or malformed Authorization header',
    })
  }

  const token = authHeader.split('Bearer ')[1].trim()
  const decoded = await verifyFirebaseIdToken(token)

  if (!decoded) {
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Invalid or expired Firebase ID token',
    })
  }

  req.user = decoded
  next()
}
