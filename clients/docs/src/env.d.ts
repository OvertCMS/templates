/// <reference types="astro/client" />

interface ImportMetaEnv {
  readonly OVERTCMS_URL?: string;
  readonly OVERTCMS_SITE?: string;
  readonly OVERTCMS_DELIVERY_URL?: string;
  readonly OVERTCMS_DELIVERY_API_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
