import { ROLES } from '@routekart/shared';
import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { jsonOptions } from './common';

const userSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    name: { type: String, required: true, trim: true },
    // Unique across all businesses: login is by phone, before we know the business.
    phone: { type: String, required: true, unique: true },
    role: { type: String, enum: ROLES, required: true },
    passwordHash: { type: String, required: true, select: false },
  },
  {
    timestamps: true,
    toJSON: {
      ...jsonOptions,
      transform: (doc: unknown, ret: Record<string, unknown>) => {
        delete ret.passwordHash;
        return jsonOptions.transform(doc, ret);
      },
    },
  },
);

export type User = InferSchemaType<typeof userSchema>;
export type UserDocument = HydratedDocument<User>;
export const UserModel = model('User', userSchema);
