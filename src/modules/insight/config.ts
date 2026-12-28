import { z } from 'zod';

export const hotelConfig = z.object({
  name: z.string().trim().min(1, 'Enter the hotel name').max(80),
  rooms: z.coerce.number().int().min(1, 'At least one room').max(2000),
  unavailable: z.coerce.number().int().min(0).max(2000),
  appliesFrom: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a date')]).default(''),
}).refine((c) => c.unavailable < c.rooms, { message: 'Unavailable rooms must be fewer than total rooms' });
