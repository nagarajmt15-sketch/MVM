-- Runs automatically on initial PostgreSQL container volume initialization.
-- Primary database (mvm_studio) and owner (mvm_app) are created by POSTGRES_DB / POSTGRES_USER.
CREATE DATABASE mvm_studio_test OWNER mvm_app;
