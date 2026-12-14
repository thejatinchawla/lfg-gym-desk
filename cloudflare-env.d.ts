declare namespace Cloudflare {
  interface Env {
    SUPABASE_GATEWAY_URL?: string;
    SUPABASE_GATEWAY_TOKEN?: string;
    GYM_OWNER_EMAIL?: string;
    K30_BRIDGE_TOKEN?: string;
    K30_DEVICE_SERIAL?: string;
    BUCKET?: R2Bucket;
  }
}
