export interface User {
  id: number;
  username: string;
  email:string;
  password_hash: string;
  wallet_balance: number;
  upi_id?: string;
  status: 'active' | 'blocked';
  publicKey?: JsonWebKey;
  privateKey?: JsonWebKey;
}

export interface Tournament {
  id: number;
  title: string;
  game_name: string;
  entry_fee: number;
  prize_pool: number;
  match_time: string;
  commission_percentage: number;
  room_id?: string;
  room_password?: string;
  status: 'Upcoming' | 'Live' | 'Completed';
  winners?: { rank: number; user_id: number; prize_amount: number }[];
  rules?: string;
}

export interface Participant {
  id: number;
  user_id: number;
  tournament_id: number;
}

export interface Transaction {
  id: number;
  user_id: number;
  amount: number;
  type: 'credit' | 'debit';
  description: string;
  created_at: string;
}

export interface Deposit {
    id: number;
    user_id: number;
    amount: number;
    transaction_id: string;
    status: 'Pending' | 'Completed' | 'Rejected';
    created_at: string;
}

export interface Withdrawal {
    id: number;
    user_id: number;
    amount: number;
    status: 'Pending' | 'Completed';
    created_at: string;
}

export interface Setting {
    setting_key: 'upi_id' | 'qr_code_url' | 'admin_email' | 'admin_phone';
    setting_value: string;
}

export interface ChatMessage {
    id: number;
    user_id: number;
    sender: 'user' | 'admin' | 'assistant';
    message: string;
    timestamp: string;
    is_read?: boolean;
    attachment?: {
        name: string;
        url: string; // for images, this will be a data URL
        type: 'image' | 'file';
    };
    isEncrypted?: boolean;
}
