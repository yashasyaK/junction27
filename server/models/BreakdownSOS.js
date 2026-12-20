import mongoose from 'mongoose';

const breakdownSOSSchema = new mongoose.Schema(
  {
    requesterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Factory',
      required: true,
      index: true,
    },
    partQuery: { type: String, trim: true, maxlength: 500, default: '' },
    partPhotoUrl: { type: String, default: null },
    status: {
      type: String,
      enum: ['SEARCHING', 'PENDING_APPROVAL', 'DISPATCH_READY', 'COMPLETED'],
      default: 'SEARCHING',
      index: true,
    },
    matchedSupplierId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Factory',
      default: null,
    },
    matchedInventoryItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InventoryItem',
      default: null,
    },
    settlementMode: {
      type: String,
      enum: ['UPI_INVOICE', '48HR_REPLACEMENT'],
      default: null,
    },
    verificationPhotoUrl: { type: String, default: null },
    gatePassCode: { type: String, default: null, select: false },
  },
  { timestamps: true }
);

export default mongoose.model('BreakdownSOS', breakdownSOSSchema);
