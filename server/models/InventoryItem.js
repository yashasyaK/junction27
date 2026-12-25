import mongoose from 'mongoose';

const inventoryItemSchema = new mongoose.Schema(
  {
    factoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Factory',
      required: true,
      index: true,
    },
    rawName: { type: String, required: true, trim: true, maxlength: 200 },
    normalizedCode: { type: String, required: true, trim: true, maxlength: 100 },
    category: { type: String, required: true, trim: true, maxlength: 100 },
    brand: { type: String, trim: true, maxlength: 100, default: null },
    qty: { type: Number, required: true, min: 0, default: 0 },
    isShareable: { type: Boolean, default: false, index: true },
    condition: { type: String, enum: ['NEW_SEALED', 'USED_SURPLUS'], default: 'NEW_SEALED', index: true },
    hasPapers: { type: Boolean, default: true },
    priceEstimate: { type: Number, min: 0, default: null },
    demoKey: { type: String, select: false },
  },
  { timestamps: true }
);

inventoryItemSchema.index(
  { factoryId: 1, normalizedCode: 1 },
  { unique: true }
);
inventoryItemSchema.index({ isShareable: 1, normalizedCode: 1 });

export default mongoose.model('InventoryItem', inventoryItemSchema);
