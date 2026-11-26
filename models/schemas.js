/**
 * 6N EVENT MANAGEMENT — Mongoose Database Schemas
 * Used automatically when MONGO_URI is configured in .env.
 */

import mongoose from 'mongoose';
import {
  TASK_STATUSES,
  TASK_PRIORITIES,
  PAYMENT_STATUSES,
} from '../public/js/eventLogic.js';

const baseSchemaOptions = {
  timestamps: true,
  toJSON: {
    virtuals: true,
    versionKey: false,
    transform(_doc, ret) {
      ret.id = ret._id.toString();
      delete ret._id;
      return ret;
    },
  },
};

const eventSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 140 },
    date: { type: String, required: true, trim: true, maxlength: 30 },
    venue: { type: String, required: true, trim: true, maxlength: 160 },
    totalBudget: { type: Number, required: true, min: 0 },
    description: { type: String, default: '', trim: true, maxlength: 800 },
  },
  baseSchemaOptions
);

const taskSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    status: { type: String, enum: TASK_STATUSES, default: 'Pending' },
    priority: { type: String, enum: TASK_PRIORITIES, default: 'Medium' },
    dueDate: { type: String, default: '', trim: true, maxlength: 30 },
    assignee: { type: String, default: '', trim: true, maxlength: 100 },
    notes: { type: String, default: '', trim: true, maxlength: 500 },
  },
  baseSchemaOptions
);

const vendorSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 140 },
    serviceCategory: { type: String, required: true, trim: true, maxlength: 80 },
    contactInfo: { type: String, required: true, trim: true, maxlength: 180 },
    agreedCost: { type: Number, required: true, min: 0 },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: 'Pending' },
  },
  baseSchemaOptions
);

const scheduleItemSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, index: true },
    timeSlot: { type: String, required: true, trim: true, maxlength: 40 },
    endTime: { type: String, default: '', trim: true, maxlength: 40 },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    location: { type: String, required: true, trim: true, maxlength: 140 },
    assignedLead: { type: String, default: '', trim: true, maxlength: 140 },
    notes: { type: String, default: '', trim: true, maxlength: 400 },
  },
  baseSchemaOptions
);

const budgetCategorySchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, index: true },
    category: { type: String, required: true, trim: true, maxlength: 80 },
    allocatedAmount: { type: Number, required: true, min: 0 },
  },
  baseSchemaOptions
);

budgetCategorySchema.index({ eventId: 1, category: 1 }, { unique: true });

const expenseSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    category: { type: String, required: true, trim: true, maxlength: 80 },
    vendorId: { type: String, default: '', trim: true, maxlength: 64 },
    vendorName: { type: String, default: '', trim: true, maxlength: 140 },
    amount: { type: Number, required: true, min: 0.01 },
    date: { type: String, required: true, trim: true, maxlength: 30 },
    notes: { type: String, default: '', trim: true, maxlength: 500 },
  },
  baseSchemaOptions
);

export const EventModel =
  mongoose.models.Event || mongoose.model('Event', eventSchema);
export const TaskModel =
  mongoose.models.Task || mongoose.model('Task', taskSchema);
export const VendorModel =
  mongoose.models.Vendor || mongoose.model('Vendor', vendorSchema);
export const ScheduleItemModel =
  mongoose.models.ScheduleItem ||
  mongoose.model('ScheduleItem', scheduleItemSchema);
export const BudgetCategoryModel =
  mongoose.models.BudgetCategory ||
  mongoose.model('BudgetCategory', budgetCategorySchema);
export const ExpenseModel =
  mongoose.models.Expense || mongoose.model('Expense', expenseSchema);
