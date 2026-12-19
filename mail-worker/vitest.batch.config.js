import { defineWorkersConfig } from '@cloudflare/vitest-pool-workers/config';

export default defineWorkersConfig({
	test: {
		include: ['test/batch.spec.js', 'test/receive-link.spec.js', 'test/account-search.spec.js'],
		poolOptions: {
			workers: {
				miniflare: {
					compatibilityDate: '2025-03-01',
					compatibilityFlags: ['nodejs_compat'],
					d1Databases: ['db']
				}
			}
		}
	}
});
