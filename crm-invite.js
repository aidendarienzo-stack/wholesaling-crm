"use strict";
const token=new URLSearchParams(location.hash.slice(1)).get("token");
const form=document.getElementById("setup"), status=document.getElementById("status"), submit=document.getElementById("submit");
const config=window.CRM_CONFIG;
let accessToken=null;
const headers={"apikey":config.key,"Content-Type":"application/json"};
function fail(s){status.textContent=s;submit.disabled=false}
if(!token||!/^([a-zA-Z0-9_-]{24,256})$/.test(token)){form.hidden=true;status.textContent="This invitation link is missing or invalid. Ask your manager for a new link."}
form.addEventListener("submit",async ev=>{
 ev.preventDefault();if(submit.disabled)return;const password=document.getElementById("password").value;
 if(password.length<12||password!==document.getElementById("confirm").value){fail("Use matching passwords of at least 12 characters.");return}
 submit.disabled=true;status.textContent="Setting up your account…";
 try {
  if(!accessToken){
   const verify=await fetch(config.url+"/auth/v1/verify",{method:"POST",headers,body:JSON.stringify({type:"invite",token_hash:token})});const data=await verify.json();
   if(!verify.ok||!data.access_token){fail("This invitation is expired or already used. Ask your manager for a new invitation.");return}
   accessToken=data.access_token;history.replaceState(null,"",location.pathname);
  }
  const update=await fetch(config.url+"/auth/v1/user",{method:"PUT",headers:{...headers,Authorization:"Bearer "+accessToken},body:JSON.stringify({password})});
  if(!update.ok){fail("Could not set that password. Choose a stronger password and try again without closing this page.");return}
  await fetch(config.url+"/auth/v1/logout?scope=local",{method:"POST",headers:{...headers,Authorization:"Bearer "+accessToken}}).catch(()=>{});
  accessToken=null;form.reset();form.hidden=true;status.textContent="Password set successfully. Return to the CRM and sign in with your email and new password.";
 } catch(e){fail("Connection interrupted. Try again without closing this page.")}
});
