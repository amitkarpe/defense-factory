import type { DataProvider } from '@refinedev/core';

/** Where the Estate server listens. CI and dev override it with VITE_DF_ESTATE_URL. */
export const estateURL = import.meta.env.VITE_DF_ESTATE_URL ?? 'http://127.0.0.1:4704';

/** One fetch for every call to the Estate server; the server's own error text is shown to the person. */
export async function estateRequest(path: string, init?: RequestInit) {
  const response = await fetch(estateURL + '/estate' + path, init);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error ?? 'Estate server did not answer');
  }
  return response.json();
}

const unsupported = async (): Promise<never> => { throw new Error('Use an approved estate plan'); };

/**
 * The Refine data provider for the Estate tab. Reads only: the list (paged, filtered, sorted on the
 * server) and `custom` GETs such as /facets. Anything that changes data goes through an approved plan (M4).
 */
export function estateProvider(mode='MOCK',token=''):DataProvider {return {
  getApiUrl: () => estateURL + '/estate',
  getList: async ({ pagination, filters, sorters }) => {
    const q = new URLSearchParams({
      page: String(pagination?.currentPage ?? 1),
      pageSize: String(pagination?.pageSize ?? 25),
      mode,
    });
    for (const f of filters ?? []) if ('field' in f && f.value) q.set(f.field, String(f.value));
    if (sorters?.[0]) { q.set('sort', sorters[0].field); q.set('order', sorters[0].order); }
    return estateRequest('/resources?' + q,{headers:mode==='LIVE'?{Authorization:'Bearer '+token}:{}});
  },
  custom: async ({ url }) => ({ data: await estateRequest(url,{headers:mode==='LIVE'?{Authorization:'Bearer '+token}:{}}) }) as never,
  create:async({resource,variables,meta})=>{
    if(!['plans','live-plans'].includes(resource))return unsupported();
    return estateRequest(resource==='live-plans'?'/live/plans':'/plans',{method:'POST',headers:{...meta?.headers,...(resource==='live-plans'?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(variables)});
  },
  getOne: unsupported, update: unsupported, deleteOne: unsupported,
};}
