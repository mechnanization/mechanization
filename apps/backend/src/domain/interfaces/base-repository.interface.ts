/**
 * DI tokens. String tokens keep `application/` free of infrastructure imports.
 *
 * The repository ports these name are declared beside this file and implemented
 * in `infrastructure/repositories/`. None of them take a tenant argument: the
 * implementation resolves the tenant-scoped client from the request's
 * AsyncLocalStorage scope, so there is no parameter a caller could pass wrongly.
 */
export const TENANT_REPOSITORY = Symbol('TENANT_REPOSITORY');
export const USER_REPOSITORY = Symbol('USER_REPOSITORY');
export const REGISTRATION_REPOSITORY = Symbol('REGISTRATION_REPOSITORY');
export const PARCEL_REPOSITORY = Symbol('PARCEL_REPOSITORY');
export const ZONE_REPOSITORY = Symbol('ZONE_REPOSITORY');
export const CASE_REPOSITORY = Symbol('CASE_REPOSITORY');
export const DOCUMENT_REPOSITORY = Symbol('DOCUMENT_REPOSITORY');
export const AUDIT_REPOSITORY = Symbol('AUDIT_REPOSITORY');
export const OTP_REPOSITORY = Symbol('OTP_REPOSITORY');
export const STAFF_REFRESH_TOKEN_REPOSITORY = Symbol('STAFF_REFRESH_TOKEN_REPOSITORY');
export const IMAGE_STORAGE_SERVICE = Symbol('IMAGE_STORAGE_SERVICE');
export const CADASTRE_STORAGE_SERVICE = Symbol('CADASTRE_STORAGE_SERVICE');
export const EMAIL_SENDER = Symbol('EMAIL_SENDER');
export const SMS_SENDER = Symbol('SMS_SENDER');
export const PASSWORD_HASHER = Symbol('PASSWORD_HASHER');
export const TOTP_SERVICE = Symbol('TOTP_SERVICE');
// The platform operator realm (registry 0002): `platform-auth.interface.ts`.
export const PLATFORM_OPERATOR_REPOSITORY = Symbol('PLATFORM_OPERATOR_REPOSITORY');
export const PLATFORM_REFRESH_TOKEN_REPOSITORY = Symbol('PLATFORM_REFRESH_TOKEN_REPOSITORY');
export const PLATFORM_AUDIT_REPOSITORY = Symbol('PLATFORM_AUDIT_REPOSITORY');
export const TOTP_SECRET_CIPHER = Symbol('TOTP_SECRET_CIPHER');
export const PLATFORM_TENANT_REPOSITORY = Symbol('PLATFORM_TENANT_REPOSITORY');
export const TENANT_PROVISIONER = Symbol('TENANT_PROVISIONER');
export const PLATFORM_SUBSCRIPTION_REPOSITORY = Symbol('PLATFORM_SUBSCRIPTION_REPOSITORY');
