export interface Transaction {
  id: string
  user_id: string
  amount: number
  type: 'income' | 'expense'
  category: string
  description: string | null
  date: string
  is_recurring: boolean
  receipt_url: string | null
  trip_id: string | null
  card_id: string | null
  /** Wallet / account it was paid from or received into (migration 046) */
  account_id?: string | null
  split_id: string | null
  is_discrete: boolean
  /** Discount that lowers what tagged friends / splits are charged; `amount` stays the original (migration 051) */
  discount_type?: 'percent' | 'amount' | null
  discount_value?: number | null
  /** Waiting for money back; listed in Balances → Refunds (migration 051) */
  expected_refund?: boolean
  /** Income transaction that turned out to be the refund (link only, no effect on totals) */
  refund_tx_id?: string | null
  refund_received_at?: string | null
  contact_id: string | null
  contact_ids?: string[] | null
  created_at: string
  contacts?: { name: string; email: string | null } | null
}

export interface CardStatement {
  id: string
  card_id: string
  user_id: string
  cycle_start: string
  cycle_end: string
  imported_at: string
}

export interface Contact {
  id: string
  user_id: string
  name: string
  email: string | null
  notes: string | null
  created_at: string
}

export interface Budget {
  id: string
  user_id: string
  category: string
  amount: number
  month: number
  year: number
  created_at: string
}

export interface BudgetWithSpent extends Budget {
  spent: number
}

export interface CategoryTotal {
  category: string
  amount: number
  percentage: number
}

export interface MonthlyData {
  month: string
  income: number
  expenses: number
}

export interface Friend {
  id: string
  name: string
  email: string | null
  notes: string | null
  created_at: string
  connected: boolean
  friend_user_id: string | null
  friendship_id: string | null
  display_name?: string      // friend's own registered name if available, else saved name
  avatar_url?: string | null // only set when friend has avatar_public: true
  request_status?: 'pending' | 'accepted' | 'rejected' | null
}

export interface FriendRequest {
  id: string
  from_user_id: string
  to_user_id: string
  from_name: string
  from_email: string
  status: 'pending' | 'accepted' | 'rejected'
  created_at: string
  responded_at: string | null
}

export interface AppNotification {
  id: string
  user_id: string
  type: string
  data: Record<string, string>
  read: boolean
  created_at: string
}

export interface SplitParticipantSummary {
  id: string
  participant_name: string
  participant_email: string | null
  amount_owed: number
  is_paid: boolean
}

export interface Message {
  id: string
  sender_id: string
  receiver_id: string
  content: string
  type: 'text' | 'split'
  split_id: string | null
  created_at: string
  split?: {
    id: string
    title: string
    total_amount: number
    category: string
    date: string
    split_participants?: SplitParticipantSummary[]
  } | null
}

export interface TripBudget {
  id: string
  trip_id: string
  category: string
  amount: number
}

export interface TripMember {
  id: string
  trip_id: string
  email: string | null
  name: string | null
}

export interface TripInvitation {
  id: string
  trip_id: string
  invitee_email: string
  invitee_name: string | null
  status: string
}

export interface Trip {
  id: string
  user_id: string
  name: string
  destination: string | null
  description: string | null
  start_date: string | null
  end_date: string | null
  image_url: string | null
  budget_total: number | null
  budget_visible_to_members: boolean | null
  is_closed: boolean
  created_at: string
  trip_budgets?: TripBudget[]
  trip_members?: TripMember[]
  trip_invitations?: TripInvitation[]
  total_spent?: number
  transaction_count?: number
  is_owner?: boolean
}
