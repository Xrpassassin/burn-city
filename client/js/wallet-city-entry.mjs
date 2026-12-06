import { trustedServer } from './trusted-server.mjs';
const PROD = 'https://burn-city-game.fly.dev';
function signedToken(){try{return localStorage.getItem('bcToken')||'';}catch{return '';}}
export function installWalletCityEntry({menu, opener, closeMenu}) {
  const loc=window.location;
  if(new URLSearchParams(loc.search).get('walletcity')==='0')return;   // kill switch: no menu entry, no access check
  // Never inherit ?citysrv= or any other user-chosen origin for this private report.
  const base=trustedServer(/^(localhost|127\.0\.0\.1|\[::1\])$/.test(loc.hostname)?loc.origin:PROD,PROD,loc);
  let button,stop,current='',accessRequest=0,openRequest=0;
  const api=(path,token)=>fetch(base+'/api/wallet-city/'+path,{headers:{authorization:'Bearer '+token},credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6500)});
  const close=()=>{openRequest++;stop?.();stop=null;};
  const hide=()=>{button?.remove();button=null;close();};
  const ready=()=> {
    if(button)return;
    button=document.createElement('button');button.type='button';button.setAttribute('role','menuitem');button.id='walletCityBtn';
    button.dataset.l='Wallet City';button.setAttribute('aria-label','Wallet City');button.textContent='▥';
    button.addEventListener('click',async()=>{
      const token=signedToken(); if(!token || token!==current){hide();return;}
      const serial=++openRequest;button.disabled=true;
      try{
        const response=await api('report',token);
        if (!response.ok){if([401,403,404].includes(response.status)&&serial===openRequest)hide();return;}
        const data=await response.json();
        const {openWalletCity}=await import('./wallet-city-view.mjs');
        if (serial!==openRequest || token!==signedToken())return;
        closeMenu();
        stop=openWalletCity(data,{onClose:()=>{stop=null;opener?.focus();},isCurrent:()=>token===signedToken(),
          loadHolders:async params=>{
            if(token!==signedToken())throw Error('stale Wallet City session');
            const r=await api('holders?'+params,token);
            return {status:r.status,data:r.ok?await r.json():null};
          }});
      } catch { /* Offline and stale sessions never display a private snapshot. */ }
      finally {if(button)button.disabled=false;}
    });
    menu.append(button);
  };
  const check=async()=>{
    const token=signedToken(), serial=++accessRequest;
    if(token!==current){current=token;hide();}
    if(!token)return;
    try{
      const r=await api('access',token);
      const allowed=r.ok&&(await r.json()).allowed===true;
      if(serial!==accessRequest || token!==signedToken())return;
      if(allowed)ready();else hide();
    }catch{if(serial===accessRequest)hide();}
  };
  window.addEventListener('bc:wallet-changed',()=>void check());
  window.addEventListener('storage',e=>{if(!e.key || e.key==='bcToken')void check();});
  window.addEventListener('bc:navigation-open',e=>{if(e.detail?.id==='more')void check();});
  window.addEventListener('focus',()=>void check());
  void check();
}
