import mongoose from 'mongoose';

const factorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    plotNo: { type: String, trim: true, default: null },
    zone: {
      type: String,
      required: true,
      enum: ['Hingna', 'Butibori', 'MIHAN', 'GhatRoad'],
    },
    type: { type: String, required: true, enum: ['FACTORY', 'DEALER'] },
    verifiedBy: { type: String, default: 'Demo seed — unverified' },
    warningStrikes: { type: Number, min: 0, default: 0 },
    phone: { type: String, default: null, select: false },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        required: true,
        default: 'Point',
      },
      coordinates: {
        type: [Number],
        required: true,
        validate: {
          validator: (coordinates) =>
            coordinates.length === 2 &&
            coordinates.every(Number.isFinite) &&
            coordinates[0] >= -180 &&
            coordinates[0] <= 180 &&
            coordinates[1] >= -90 &&
            coordinates[1] <= 90,
          message: 'location.coordinates must be a valid [longitude, latitude] pair',
        },
      },
    },
  },
  { timestamps: true }
);

factorySchema.index({ location: '2dsphere' });
factorySchema.index({ name: 1, zone: 1 }, { unique: true });

export default mongoose.model('Factory', factorySchema);
