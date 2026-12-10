export type StreamStatus = 'off' | 'connecting' | 'live' | 'error'

export interface Client {
  id: number
  user_id: number
  name: string
  client_id: string
  api_key_hint: string
  has_api_secret: boolean
  has_totp: boolean
  has_password: boolean
  has_two_fa: boolean
  capital: number
  qty_multiplier: number
  copy_enabled: boolean
  is_active: boolean
  is_live: boolean
  token_expiry?: string | null
  stream: StreamStatus
  available_margin?: number | null
  proxy_enabled: boolean
  proxy_scheme: string
  proxy_host: string | null
  proxy_port: number | null
  proxy_username: string | null
  has_proxy_password: boolean
  proxy_ip: string | null
  proxy_checked_at: string | null
}

export interface ProxyTest { ok: boolean; ip: string | null; latency_ms: number | null; mofsl_reachable: boolean; error: string | null; proxy?: string }

export interface Group {
  id: number
  name: string
  multiplier: number
  members: { id: number; name: string; client_id: string; is_live: boolean }[]
}

export type Bucket = 'pending' | 'traded' | 'rejected' | 'cancelled' | 'others'

export interface Order {
  key: string
  order_id: string
  client_id: number
  client_name: string
  exchange: string
  token: number
  symbol: string
  side: 'BUY' | 'SELL' | string
  order_type: string
  product: string
  duration: string
  good_till?: string
  qty: number
  filled: number
  remaining: number
  lot_size: number
  price: number
  trigger_price: number
  avg_price: number
  status: string
  bucket: Bucket
  error: string
  placed_at: string
  last_modified: string
  tag: string
}

export interface Position {
  key: string
  client_id: number
  client_name: string
  exchange: string
  token: number
  tick: string
  symbol: string
  product: string
  net_qty: number
  buy_qty: number
  sell_qty: number
  buy_amount: number
  sell_amount: number
  buy_avg: number
  sell_avg: number
  ltp: number
  booked: number
  mtm: number
}

export interface Holding {
  key: string
  client_id: number
  client_name: string
  symbol: string
  isin: string
  exchange: string
  token: number
  tick: string
  qty: number
  blocked: number
  avg_price: number
}

export interface Tick {
  l?: number   // last price
  c?: number   // previous close
  o?: number
  h?: number
  lo?: number
  v?: number   // cumulative volume
  b?: number   // best bid
  a?: number   // best ask
  t?: number
}

export interface Scrip {
  exchange: string
  token: number
  symbol: string
  label: string
  name: string
  instrument: string
  expiry: string | null
  strike: number
  option_type: string
  lot_size: number
  tick_size: number
  key: string
}

export interface WatchItem {
  exchange: string
  token: number
  symbol: string
  lot_size: number
  key: string
}

export interface CopySetup {
  id: number
  name: string
  master_client_id: number
  enabled: boolean
  children: { client_id: number; multiplier: number }[]
  created_at: string
}

export interface User {
  id: number
  email: string
  name: string
  is_active: boolean
  is_admin: boolean
  paid_until: string | null
  plan: string | null
  max_accounts: number | null
  must_change_password: boolean
  created_at: string
}

export type UserStatus = 'active' | 'disabled' | 'expired'

export interface AdminUser extends User {
  notes: string | null
  last_login_at: string | null
  status: UserStatus
  accounts: number
  live_accounts: number
  online: boolean
}

export interface AuthConfig { registration: boolean; email_reset: boolean; support_contact: string; trial_days: number }

export type GttStatus = 'active' | 'triggering' | 'triggered' | 'partial' | 'failed' | 'cancelled' | 'expired'

export interface GttLeg { trigger: number; dir: 'above' | 'below'; order_type: 'LIMIT' | 'MARKET'; price: number }

export interface GttRule {
  id: number
  exchange: string
  token: number
  key: string
  symbol: string
  lot_size: number
  side: 'BUY' | 'SELL'
  product: string
  kind: 'single' | 'oco'
  accounts: { client_id: number; lots: number; name: string }[]
  leg1: GttLeg
  leg2: GttLeg | null
  ltp_at_create: number
  status: GttStatus
  expires_on: string
  created_at: string
  triggered_at: string | null
  triggered_leg: number | null
  trigger_ltp: number | null
  results: { client_id: number; client_name: string; lots: number; status: string; order_id?: string; message?: string }[] | null
  note: string | null
}
