// Local interoperability probe. Public address display only; never authenticates.
export async function probeJoey(scope) {
  const wallet = [scope?.joey, scope?.xrpl?.joey].find(
    candidate => typeof candidate?.request === 'function' && typeof candidate?.on === 'function'
  );
  if (!wallet) return {status:'missing'};
  const params = {name:'BURN City local connection test', chain:'xrpl:0'};
  let result;
  try {
    result = typeof wallet.connect === 'function' ? await wallet.connect(params)
      : await wallet.request({method:'connect',params});
  } catch (error) {
    return {status: Number(error?.code) === 4001 ? 'cancelled' : 'failed'};
  }
  if (!result?.accounts?.length) return {status:'no-account'};
  if (result.chain !== 'xrpl:0' || (result.networkId != null && result.networkId !== 0)) {
    return {status:'wrong-network'};
  }
  const address = result.accounts[0]?.address ?? result.accounts[0];
  // Shape only: never use this value for ownership or server authentication.
  if (typeof address !== 'string' || !/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(address)) {
    return {status:'no-account'};
  }
  return {status:'connected',address};
}
