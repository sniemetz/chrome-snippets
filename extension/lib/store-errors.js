// StoreError code -> message key (the UI translates; lib/store.js stays free of display text).
import { k } from "./i18n.js";

export const STORE_ERROR_KEYS = {
  NAME_REQUIRED: k("errNameRequired"),
  CONTENT_REQUIRED: k("errContentRequired"),
  DUPLICATE_NAME: k("errDuplicateName"),
  NOT_FOUND: k("errNotFound"),
  TAG_REQUIRED: k("errTagRequired"),
};
