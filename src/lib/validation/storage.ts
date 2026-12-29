import { z } from 'zod'

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024 // 8 MiB

export const STORAGE_BUCKET = 'user-uploads'

export const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
} as const
export type AllowedMime = keyof typeof MIME_TO_EXT

const UUID_RE = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const EXT_RE = 'jpg|jpeg|png|webp|heic'

export const imagePathSchema = z
  .string()
  .max(256)
  .regex(
    new RegExp(`^${UUID_RE}/(observations/${UUID_RE}|avatar)\\.(${EXT_RE})$`),
    'Ogiltig bildsökväg',
  )

export type CreateUploadUrlInput = {
  purpose: 'observation' | 'avatar'
  mimeType: AllowedMime
  draftId?: string
}
