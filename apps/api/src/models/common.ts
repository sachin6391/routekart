import { Schema } from 'mongoose';

/** JSON output: `id` instead of `_id`, no `__v`. */
export const jsonOptions = {
  virtuals: true,
  versionKey: false,
  transform: (_doc: unknown, ret: Record<string, unknown>) => {
    delete ret._id;
    return ret;
  },
};

/** GeoJSON point. coordinates are [lng, lat]. */
export const pointSchema = new Schema(
  {
    type: { type: String, enum: ['Point'], required: true },
    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator: (v: number[]) => v.length === 2,
        message: 'coordinates must be [lng, lat]',
      },
    },
  },
  { _id: false, id: false },
);
