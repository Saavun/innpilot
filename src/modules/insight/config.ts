import { z } from 'zod';
import { DEFAULT_CONFIG } from './sample';

export const hotelConfig = z.object({
  name: z.string().trim().min(1, 'Enter the hotel name').max(80),
  rooms: z.coerce.number().int().min(1, 'At least one room').max(2000),
  unavailable: z.coerce.number().int().min(0).max(2000),
}).refine((c) => c.unavailable < c.rooms, { message: 'Unavailable rooms must be fewer than total rooms' });

/** Settings live in a cookie until the InnSight data model is approved. */
export function readConfig(raw: string | undefined) {
  if (!raw) return DEFAULT_CONFIG;
  try {
    const parsed = hotelConfig.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : DEFAULT_CONFIG;
  } catch {
    return DEFAULT_CONFIG;
  }
}
