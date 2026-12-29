export type IdCardType = 'AADHAAR' | 'DRIVING_LICENSE' | 'VOTER_ID';
export type BillStatus = 'OPEN' | 'PARTIAL' | 'CLOSED';
export type ReturnStatus = 'PENDING' | 'PARTIALLY_RETURNED' | 'ALL_RETURNED';
export type PaymentMethod = 'CASH' | 'UPI';

export interface RentalRules {
  baseDayHours: number;
  graceHours: number;
  minRentalDays: number;
}

export interface PublicConfig {
  shopName: string;
  currencySymbol: string;
  billPrefix: string;
  rental: RentalRules;
}

export interface AuthUser {
  id: string;
  fullName: string;
  username: string;
}

export interface AuthResponse {
  accessToken: string;
  user: AuthUser;
}

export interface Tool {
  _id: string;
  name: string;
  category: string;
  dailyRate: number;
  description: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface BillItem {
  _id: string;
  toolId: string;
  toolName: string;
  dailyRate: number;
  quantity: number;
  returnedQuantity: number;
  remainingQuantity: number;
  ongoingDays: number;
  ongoingEstimatedAmount: number;
  finalizedReturnedAmount: number;
}

export interface ReturnEvent {
  _id: string;
  itemId: string;
  toolId: string;
  toolName: string;
  quantityReturned: number;
  rentedAt: string;
  returnedAt: string;
  elapsedHours: number;
  daysCharged: number;
  dailyRate: number;
  lineAmount: number;
  paymentId?: string | null;
}

export interface PaymentRecord {
  _id: string;
  amount: number;
  method: PaymentMethod;
  paidAt: string;
  note: string;
  linkedReturnEventIds?: string[];
}

export interface BillSummary {
  asOf: string;
  elapsedMs: number;
  elapsedHours: number;
  currentBilledDays: number;
  humanDuration: string;
  totalRentedQty: number;
  totalReturnedQty: number;
  totalRemainingQty: number;
  finalizedAmount: number;
  ongoingEstimatedAmount: number;
  totalEstimatedBillAmount: number;
  paidAmount: number;
  balanceDueOnFinalized: number;
  estimatedTotalDue: number;
}

export interface Bill {
  _id: string;
  billNo: string;
  customerName: string;
  customerAddress: string;
  mobileNumber: string;
  idCardType: IdCardType;
  idCardNumber?: string;
  rentedAt: string;
  items: BillItem[];
  returnEvents: ReturnEvent[];
  payments: PaymentRecord[];
  finalizedAmount: number;
  paidAmount: number;
  balanceDue: number;
  returnStatus: ReturnStatus;
  status: BillStatus;
  closedAt: string | null;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  summary: BillSummary;
}

export interface DashboardStats {
  totalBills: number;
  openCount: number;
  partialCount: number;
  closedCount: number;
  activeToolsOutCount: number;
  totalRevenueCollected: number;
  totalOutstandingBalance: number;
}
