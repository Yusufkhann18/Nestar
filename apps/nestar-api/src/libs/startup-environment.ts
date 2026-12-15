import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

// The existing JWT module reads its signing key when it is imported.
if (existsSync('.env')) loadEnvFile();
if (!process.env.SECRET_TOKEN?.trim() && process.env.JWT_SECRET?.trim()) {
	process.env.SECRET_TOKEN = process.env.JWT_SECRET;
}
