import { z } from 'zod'

export const latitudeSchema = z
  .number()
  .gte(-90, 'Latitud måste vara mellan -90 och 90')
  .lte(90, 'Latitud måste vara mellan -90 och 90')

export const longitudeSchema = z
  .number()
  .gte(-180, 'Longitud måste vara mellan -180 och 180')
  .lte(180, 'Longitud måste vara mellan -180 och 180')
