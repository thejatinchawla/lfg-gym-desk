declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    GYM_OWNER_EMAIL?: string;
    K30_BRIDGE_TOKEN?: string;
    K30_DEVICE_SERIAL?: string;
    BUCKET?: R2Bucket;
  }
}
