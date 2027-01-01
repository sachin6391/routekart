import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';

/** Someone who logged in to a shop's customer page. The same phone is a separate customer per shop. */
const customerSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    /** 10 digits, proved with an OTP. */
    phone: { type: String, required: true },
  },
  { timestamps: true },
);
customerSchema.index({ businessId: 1, phone: 1 }, { unique: true });

export type Customer = InferSchemaType<typeof customerSchema>;
export type CustomerDocument = HydratedDocument<Customer>;
export const CustomerModel = model('Customer', customerSchema);

/** Login OTP state, one per phone and shop. It also counts the SMS sent in the current hour. */
const customerOtpSchema = new Schema({
  businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
  phone: { type: String, required: true },
  /** bcrypt. Removed once used. */
  otpHash: { type: String },
  attempts: { type: Number, required: true, default: 0 },
  otpExpiresAt: { type: Date, required: true },
  sentAt: { type: Date, required: true },
  sends: { type: Number, required: true },
  windowEndsAt: { type: Date, required: true },
});
customerOtpSchema.index({ businessId: 1, phone: 1 }, { unique: true });
customerOtpSchema.index({ windowEndsAt: 1 }, { expireAfterSeconds: 60 * 60 });
export const CustomerOtpModel = model('CustomerOtp', customerOtpSchema);

/** Only the SHA-256 hash of a session token is stored. Logging out deletes the session. */
const customerSessionSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);
customerSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const CustomerSessionModel = model('CustomerSession', customerSessionSchema);
