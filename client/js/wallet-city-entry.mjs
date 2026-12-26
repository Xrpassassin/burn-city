import { trustedServer } from './trusted-server.mjs';
const PROD = 'https://burn-city-game.fly.dev';
function signedToken(){try{return localStorage.getItem('bcToken')||'';}catch{return '';}}
export function installWalletCityEntry({menu, opener, closeMenu}) {
  const loc=window.location;
  if(new URLSearchParams(loc.search).get('walletcity')==='0')return;   // kill switch: no menu entry, no access check
  // Never inherit ?citysrv= or any other user-chosen origin for this private report.
  const base=trustedServer(/^(localhost|127\.0\.0\.1|\[::1\])$/.test(loc.hostname)?loc.origin:PROD,PROD,loc);
  let button,stop,current='',accessRequest=0,openRequest=0;
  let keeperButton,keeperStop,keeperTimer=null,keeperDeadline=null,keeperRequest=0,keeperNotice,noticeTimer;
  const api=(path,token,timeout=6500)=>fetch(base+'/api/wallet-city/'+path,{headers:{authorization:'Bearer '+token},credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(timeout)});
  function tellKeeper(message){
    if(!keeperNotice){
      keeperNotice=document.createElement('div');keeperNotice.setAttribute('role','status');keeperNotice.className='firekeeper-entry-status';
      Object.assign(keeperNotice.style,{position:'fixed',zIndex:'1000',left:'12px',bottom:'calc(env(safe-area-inset-bottom) + 14px)',maxWidth:'calc(100vw - 50px)',
        padding:'9px 12px',background:'#211429',color:'#ffeccc',borderRadius:'8px',font:'13px system-ui'});
      document.body.append(keeperNotice);
    }
    keeperNotice.textContent=message;keeperNotice.hidden=false;
    clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>{if(keeperNotice)keeperNotice.hidden=true;},5500);
  }
  function keeperCleanup(){
    keeperRequest++;clearTimeout(keeperTimer);clearTimeout(keeperDeadline);keeperTimer=null;keeperDeadline=null;
    const remove=keeperStop;keeperStop=null;remove?.();
  }
  function keeperMenu(token){
    if(!token){keeperButton?.remove();keeperButton=null;keeperCleanup();return;}
    if(keeperButton)return;
    keeperButton=document.createElement('button');keeperButton.type='button';keeperButton.id='firekeeperWalletCityBtn';
    keeperButton.setAttribute('role','menuitem');keeperButton.dataset.l='Wallet City · Firekeeper Edition';
    keeperButton.setAttribute('aria-label','Wallet City · Firekeeper Edition');keeperButton.textContent='🔥';
    keeperButton.addEventListener('click',async()=>{
      const token=signedToken();if(!token)return;
      keeperCleanup();const serial=++keeperRequest,launch=keeperButton;launch.disabled=true;
      try{
        const r=await api('firekeeper',token);
        if(serial!==keeperRequest||token!==signedToken()||document.hidden)return;
        if(!r.ok){tellKeeper(r.status===403?'This wallet does not have a currently verified Firekeeper.':'Firekeeper verification is unavailable. Try again shortly.');return;}
        const data=await r.json();
        const {openFirekeeperCity}=await import('./wallet-city-firekeeper-view.mjs');
        if(serial!==keeperRequest||token!==signedToken()||document.hidden||data.allowed!==true)return;
        close();closeMenu();
        keeperStop=openFirekeeperCity(data,{onClose:()=>{keeperCleanup();opener?.focus();},isCurrent:()=>token===signedToken()&&!document.hidden});
        // Renew only while open. Verification failure, timeout, tab hide or wallet
        // change closes the edition; it never changes invite-only permissions.
        const renew=async()=>{
          if(serial!==keeperRequest||token!==signedToken()||document.hidden){keeperCleanup();return;}
          try{
            const result=await api('firekeeper?check=1',token);
            if(serial!==keeperRequest)return;
            if(!result.ok||(await result.json()).allowed!==true)throw Error('pass_not_verified');
            if(serial!==keeperRequest)return;
            lease();
          }catch{if(serial===keeperRequest){keeperCleanup();tellKeeper('Firekeeper access could not be reverified.');}}
        };
        function lease(){
          clearTimeout(keeperDeadline);
          keeperDeadline=setTimeout(()=>{if(serial===keeperRequest)keeperCleanup();},30000);
          keeperTimer=setTimeout(()=>void renew(),22000);
        }
        lease();
      }catch{if(serial===keeperRequest)tellKeeper('Could not open Firekeeper Edition. Try again shortly.');}
      finally{launch.disabled=false;}
    });
    menu.append(keeperButton);
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)keeperCleanup();});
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
        keeperCleanup();closeMenu();
        stop=openWalletCity(data,{onClose:()=>{stop=null;opener?.focus();},isCurrent:()=>token===signedToken(),
          loadEcoRanks:async params=>{
            if(token!==signedToken())throw Error('stale Wallet City session');
            const r=await api('eco-ranks?'+params,token,24000);
            return {status:r.status,data:r.ok?await r.json():null};
          },
          loadTop:async params=>{
            if(token!==signedToken())throw Error('stale Wallet City session');
            const r=await api('top?'+params,token,16000);
            return {status:r.status,data:r.ok?await r.json():null};
          },
          loadPoolHolders:async key=>{
            if(token!==signedToken())throw Error('stale Wallet City session');
            const r=await api('pool-holders?'+new URLSearchParams({pool:key}),token,15500);
            return {status:r.status,data:r.ok?await r.json():null};
          },
          loadDistrictRanks:async market=>{
            if(token!==signedToken())throw Error('stale Wallet City session');
            const r=await api('district-ranks?'+new URLSearchParams({market}),token,26000);
            return {status:r.status,data:r.ok?await r.json():null};
          },
          loadPnl:async (key,chainMarket)=>{
            if(token!==signedToken())throw Error('stale Wallet City session');
            const r=await api('pnl?'+new URLSearchParams({wallet:key,...(chainMarket&&{chain_market:chainMarket})}),token,26000);
            return {status:r.status,data:r.ok?await r.json():null};
          },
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
    if(token!==current){current=token;hide();keeperCleanup();}
    keeperMenu(token);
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
