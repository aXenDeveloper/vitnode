export const USER_EMAIL_MAX_LENGTH = 255;
export const USER_NAME_MAX_LENGTH = 255;
/** Letters, digits and `. _ @ -`, with single spaces between them. */
export const USER_NAME_PATTERN = /^(?!.* {2})[\p{L}\p{N}._@ -]*$/u;

export const USER_PASSWORD_MAX_LENGTH = 1024;
