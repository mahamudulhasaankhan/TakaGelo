import './servicesHttp.ts';

import authServices from './servicesAuth.ts';
import dataServices from './servicesData.ts';
import accountServices from './servicesAccount.ts';
import transactionServices from './servicesTransaction.ts';
import categoryServices from './servicesCategory.ts';
import importServices from './servicesImport.ts';
import explorerServices from './servicesExplorer.ts';
import miscServices from './servicesMisc.ts';

export type { ApiResponsePromise } from './servicesHttp.ts';

export default {
    ...miscServices,
    ...authServices,
    ...dataServices,
    ...accountServices,
    ...transactionServices,
    ...categoryServices,
    ...importServices,
    ...explorerServices
};
