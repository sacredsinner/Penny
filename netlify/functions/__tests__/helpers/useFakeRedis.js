// Preloaded by `npm run test:redis` so every test runs against the Redis backend.
import { __setRedisClientForTests } from '../../utils/storage.js';
import { createFakeRedis } from './fakeRedis.js';

__setRedisClientForTests(createFakeRedis());
