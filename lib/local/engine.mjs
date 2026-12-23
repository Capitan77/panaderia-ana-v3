import {mergeLines,summarize} from '../domain/money.mjs';
import {inCoverage,fulfillmentEstimate,withFulfillmentDefaults,validEtaMinutes,canTransition,PASSWORD_MIN,PASSWORD_MAX} from '../domain/rules.mjs';
const uuid=()=>crypto.randomUUID(), now=()=>new Date().toISOString();
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const check=(condition,message,status)=>{if(!condition)fail(message,status);};
const clean=(x,max=200)=>String(x??'').trim().slice(0,max);
const integer=(n,min=0,max=100000000)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const emailOf=x=>clean(x).toLowerCase();
const active=x=>x.active!==false;
const ordered=x=>x.filter(active).sort((a,b)=>(a.position??0)-(b.position??0));
const hex=x=>Array.from(new Uint8Array(x),b=>b.toString(16).padStart(2,'0')).join('');
async function hash(text,salt=uuid()) {const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(text),'PBKDF2',false,['deriveBits']);return {salt,hash:hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:210000,hash:'SHA-256'},k,256))};}
async function matches(text,stored){if(!stored?.salt)return false;const h=(await hash(text,stored.salt)).hash;let diff=0;for(let i=0;i<h.length;i++)diff|=h.charCodeAt(i)^stored.hash.charCodeAt(i);return diff===0;}
const getUser=(s,token)=>{const t=s.sessions.find(x=>x.id===token&&x.expires>Date.now());return t?s.users.find(x=>x.id===t.user_id):null;};
const balance=(s,id)=>s.ledger.filter(x=>x.user_id===id).reduce((a,x)=>a+x.amount,0);
const profile=u=>({id:u.id,full_name:u.full_name,phone:u.phone,role:u.role});
const member=(s,u)=>u?{id:u.id,email:u.email,profile:profile(u),address:s.addresses.find(a=>a.user_id===u.id)??null,balance:balance(s,u.id),phone_verified:false}:null;
function login(s,u){s.sessions=s.sessions.filter(x=>x.expires>Date.now());const t={id:uuid()+uuid(),user_id:u.id,expires:Date.now()+7*86400000};s.sessions.push(t);return {token:t.id};}
function address(s,u,d){const z=s.zones.find(x=>x.id===d.zone_id);check(z&&inCoverage(z,d),'Dirección fuera de cobertura.');const street=clean(d.street,180),number=clean(d.number,30);check(street.length>=2&&number,'Completa tu dirección.');const old=s.addresses.find(x=>x.user_id===u.id);const a={id:old?.id??uuid(),user_id:u.id,zone_id:z.id,department:z.department,province:z.province,district:z.district,street,number,reference:clean(d.reference,300),lat:d.lat??null,lng:d.lng??null,updated_at:now()};s.addresses=s.addresses.filter(x=>x.user_id!==u.id);s.addresses.push(a);return a;}
function record(s,u,amount,order_id,kind,description){if(!amount)return;s.ledger.push({id:uuid(),user_id:u.id,amount,order_id,kind,description,created_at:now()});}
const audit=(s,u,action,entity)=>s.audit.push({id:uuid(),actor_id:u.id,action,resource:entity.split('/')[0],resource_id:entity.split('/').slice(1).join('/'),created_at:now()});
const kinds=['products','variants','categories','banners','pages','faqs','zones','settings','messages'];
const fields={products:'category_id name slug description image_url image_alt allergens active position',variants:'product_id sku label price_cents points_cost stock active',categories:'name section position active',banners:'title subtitle image_url image_only cta_label href section position active',pages:'title intro blocks active',faqs:'question answer position active',zones:'department province district name fee_cents active coverage lat lng radius_km',settings:'name tagline logo_url address contact_email phone whatsapp points_per_sol min_redeem_points store_open delivery_enabled pickup_enabled delivery_eta_minutes pickup_eta_minutes',messages:'status'};
const imageOK=v=>v===''||typeof v==='string'&&(/^\/(?:brand|images|media)\/[a-zA-Z0-9_.-]+$/.test(v)||/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v));
function saveContent(s,u,k,b){check(kinds.includes(k),'Sección no válida.');const rows=s[k],existing=rows.find(x=>String(x.id)===String(b.id));if(['settings','pages','messages'].includes(k))check(existing,'Registro no encontrado.',404);if(existing)check(b.version===existing.version,'El registro cambió. Vuelve a abrirlo.',409);const r={...existing};for(const f of fields[k].split(' '))if(Object.hasOwn(b,f))r[f]=b[f];r.id=existing?.id??uuid();r.version=(existing?.version??0)+1;
 const unique=(f,scope=()=>true)=>{check(!rows.some(x=>x.id!==r.id&&scope(x)&&String(x[f]).trim().toLowerCase()===String(r[f]).trim().toLowerCase()),'Ya existe un registro con ese identificador.',409);};
 const refOK=v=>imageOK(v)&&!v.startsWith('data:')&&(!v.startsWith('/media/')||s.media.some(m=>m.url===v));
 for(const f of ['image_url','logo_url'])if(f in r)check(refOK(r[f]),'Sube una imagen local PNG, JPEG o WebP.');
 if(k==='products'){check(clean(r.name)&&/^[a-z0-9-]+$/.test(r.slug)&&s.categories.some(x=>x.id===r.category_id&&active(x)),'Completa nombre, identificador y categoría.');unique('slug');}
 if(k==='variants'){check(clean(r.sku)&&clean(r.label)&&s.products.some(x=>x.id===r.product_id)&&integer(r.price_cents)&&integer(r.points_cost,1)&&integer(r.stock,0,1000000),'Revisa SKU, precios y stock.');unique('sku');}
 if(k==='categories'){check(clean(r.name)&&['carta','coleccion'].includes(r.section),'Categoría no válida.');unique('name',x=>x.section===r.section);}
 if(k==='banners')check((r.image_only===undefined||typeof r.image_only==='boolean')&&(!r.image_only||Boolean(r.image_url))&&clean(r.title)&&['all','carta','coleccion','historia'].includes(r.section)&&['/carta','/coleccion','/historia','/cuenta/puntos'].includes(r.href),'Banner no válido.');
 if(k==='zones'){check(clean(r.department)&&clean(r.province)&&clean(r.district)&&clean(r.name)&&integer(r.fee_cents)&&['district','radius'].includes(r.coverage),'Zona no válida.');if(r.coverage==='radius')check([r.lat,r.lng,r.radius_km].every(Number.isFinite)&&Math.abs(r.lat)<=90&&Math.abs(r.lng)<=180&&r.radius_km>0,'Coordenadas o radio no válidos.');}
 if(k==='settings'){check(clean(r.name)&&integer(r.points_per_sol,0,1000)&&integer(r.min_redeem_points)&&validEtaMinutes(r.delivery_eta_minutes)&&validEtaMinutes(r.pickup_eta_minutes)&&['store_open','delivery_enabled','pickup_enabled'].every(key=>typeof r[key]==='boolean'),'Configuración no válida. Los tiempos estimados deben ser minutos enteros entre 1 y 1440.');}
 if(k==='pages')check(Array.isArray(r.blocks)&&r.blocks.length<=10&&r.blocks.every(x=>typeof x.title==='string'&&typeof x.text==='string'&&refOK(x.image_url??'')),'Bloques no válidos.');
 if(k==='faqs')check(clean(r.question)&&clean(r.answer,4000),'Completa pregunta y respuesta.');
 if(k==='messages')check(['new','resolved'].includes(r.status),'Estado no válido.');
 if(existing)rows[rows.indexOf(existing)]=r;else rows.push(r);if(k==='products'&&b.primary_variant){const v=b.primary_variant;const existingVariant=s.variants.find(x=>x.id===v.id);check(!v.id||existingVariant?.product_id===r.id,'Presentación no válida.');saveContent(s,u,'variants',{...v,product_id:r.id});}audit(s,u,existing?'actualizar':'crear',`${k}/${r.id}`);return r;
}
function checkout(s,u,b,clock=new Date()){check(b.provider==='test','Solo está habilitado el pago de prueba local.');check(typeof b.idempotency_key==='string'&&b.idempotency_key.length>=16&&b.idempotency_key.length<=100,'Identificador de pedido no válido.');const existing=s.orders.find(x=>x.user_id===u.id&&x.idempotency_key===b.idempotency_key);if(existing)return {url:'/pedido/'+existing.id,order_id:existing.id};const st=s.settings[0];check(st.store_open,'Los pedidos están cerrados.');check(['money','points'].includes(b.mode)&&['delivery','pickup'].includes(b.delivery),'Modalidad no válida.');check(st[b.delivery+'_enabled'],'Modalidad no disponible.');const estimate=fulfillmentEstimate(st,b.delivery,clock);let a=null,deliveryFee=0;if(b.delivery==='delivery'){a=s.addresses.find(x=>x.user_id===u.id&&x.id===b.address_id);const z=s.zones.find(x=>x.id===a?.zone_id);check(a&&inCoverage(z,a),'Dirección fuera de cobertura.');deliveryFee=z.fee_cents;}
 const items=mergeLines(b.items);check(items.length,'Carrito vacío.');const priced=items.map(line=>{const v=s.variants.find(x=>x.id===line.variant_id&&active(x));const p=s.products.find(x=>x.id===v?.product_id&&active(x));check(v&&p&&s.categories.some(c=>c.id===p.category_id&&active(c))&&v.stock>=line.quantity,'Producto no disponible o stock insuficiente.');return {...line,variant:v,product:p};});const total=summarize(priced,b.mode,deliveryFee,st.points_per_sol);check(b.expected_total===total.total&&b.expected_points===total.points,'El precio cambió. Actualiza el carrito.',409);if(b.mode==='points')check(balance(s,u.id)>=Math.max(total.points,st.min_redeem_points),'Saldo de puntos insuficiente.');const id=uuid();const o={id,code:'ANA-'+id.slice(0,8).toUpperCase(),idempotency_key:b.idempotency_key,user_id:u.id,status:'paid',mode:b.mode,delivery:b.delivery,subtotal_cents:total.subtotal,delivery_cents:total.delivery,total_cents:total.total,points_used:total.points,points_earned:total.earned,address_snapshot:a?{street:a.street,number:a.number,district:a.district,reference:a.reference}:{street:st.address||'Recojo en tienda'},customer_name:u.full_name,customer_email:u.email,scheduled_at:estimate.at,estimated_minutes:estimate.minutes,created_at:clock.toISOString(),paid_at:clock.toISOString(),expires_at:clock.toISOString(),payment_id:'local-'+id,payment_environment:'sandbox',payment_method:total.total===0?'points':'test',version:1,items:priced.map(({variant:v,product:p,quantity})=>({id:uuid(),variant_id:v.id,name:p.name+(v.label==='Unidad'?'':' · '+v.label),sku:v.sku,quantity,unit_cents:v.price_cents,unit_points:v.points_cost,image_url:p.image_url}))};
 for(const {variant,quantity} of priced){variant.stock-=quantity;variant.version++;}record(s,u,-total.points,id,'redeem','Canje '+o.code);record(s,u,total.earned,id,'earn','Compra '+o.code);o.points_balance_after=balance(s,u.id);s.orders.push(o);return {url:'/pedido/'+id,order_id:id};
}
export async function handle(s,token,path,method='GET',b={},options={}){s.settings[0]=withFulfillmentDefaults(s.settings[0]);let u=getUser(s,token);b=b??{};const p=path.split('/');const auth=()=>{check(u,'Inicia sesión para continuar.',401);return u;};const admin=()=>{auth();check(u.role==='admin','No tienes permiso.',403);};
 if(path==='bootstrap')return {settings:s.settings[0],categories:ordered(s.categories),products:ordered(s.products).filter(x=>s.categories.some(c=>c.id===x.category_id&&active(c))).map(x=>({...x,variants:ordered(s.variants.filter(v=>v.product_id===x.id))})),banners:ordered(s.banners),pages:ordered(s.pages),faqs:ordered(s.faqs),zones:ordered(s.zones),member:member(s,u),test_payments:true,sms_enabled:false};
 if(path==='auth/register'&&method==='POST'){const email=emailOf(b.email),name=clean(b.name,120),phone=clean(b.phone,25),password=String(b.password??'');check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&name.length>=2&&password.length>=PASSWORD_MIN&&password.length<=PASSWORD_MAX,`Completa tus datos y usa una contraseña de ${PASSWORD_MIN} caracteres como mínimo.`);check(!s.users.some(x=>x.email===email),'El correo ya está registrado.',409);u={id:uuid(),email,full_name:name,phone,role:'customer',password:await hash(password),created_at:now()};if(b.address)address(s,u,b.address);s.users.push(u);return login(s,u);}
 if(path==='auth/login'&&method==='POST'){u=s.users.find(x=>x.email===emailOf(b.email));check(u&&await matches(String(b.password??''),u.password),'Correo o contraseña incorrectos.',401);return login(s,u);}
 if(path==='auth/portfolio'&&method==='POST'){check(options.portfolio,'Opción no disponible.',403);u=s.users.find(x=>x.email==='visitante@ana.example');if(!u){u={id:uuid(),email:'visitante@ana.example',full_name:'Visitante',phone:'',role:'admin',password:null,recovery:null,created_at:now()};s.users.push(u);}return login(s,u);}
 if(path==='auth/logout'&&method==='POST'){s.sessions=s.sessions.filter(x=>x.id!==token);return {token:null};}
 // Los códigos visibles solo pertenecen a esta edición local de portafolio.
 // Nunca habilitar esta modalidad para cuentas reales o un servidor público.
 if(path==='auth/recover/start'&&method==='POST'){
  check(options.portfolio||options.localPreview,'Recuperación de cuenta no configurada.',403);
  const a=s.users.find(x=>x.email===emailOf(b.email)&&x.password);check(a,'No se encontró una cuenta registrada con ese correo.',404);
  check(['email','phone'].includes(b.method),'Selecciona el método de recuperación.');
  if(b.method==='phone')check(a.phone,'Esta cuenta no tiene un teléfono registrado. Elige correo electrónico.');
  const t=Date.now();check(!a.reset||t-a.reset.created_at>=30000,'Espera 30 segundos antes de generar otro código.',429);
  // Rechazo del sesgo de módulo, seis dígitos incluidos los ceros iniciales.
  let random;do{random=crypto.getRandomValues(new Uint32Array(1))[0];}while(random>=4294000000);
  const code=String(random%1000000).padStart(6,'0');const id=uuid();
  a.reset={id,code:await hash(code),created_at:t,expires:t+300000,attempts:0,verified:false};
  return {challenge_id:id,code,expires_at:a.reset.expires,method:b.method,target:b.method==='phone'?'••• ••• '+a.phone.slice(-3):a.email};
 }
 if(path==='auth/recover/verify'&&method==='POST'){
  check(options.portfolio||options.localPreview,'Recuperación no configurada.',403);
  const a=s.users.find(x=>x.email===emailOf(b.email));const r=a?.reset;
  if(!r||r.id!==b.challenge_id||r.verified||r.expires<=Date.now()||r.attempts>=5)return {ok:false,message:'El código venció o ya no es válido. Genera otro.'};
  r.attempts++;if(!/^\d{6}$/.test(String(b.code))||!await matches(String(b.code),r.code))return {ok:false,message:r.attempts>=5?'Límite de intentos alcanzado. Genera otro código.':'Código incorrecto. Inténtalo nuevamente.'};
  const resetToken=uuid()+uuid();r.verified=true;delete r.code;r.token=await hash(resetToken);r.expires=Date.now()+300000;return {ok:true,reset_token:resetToken};
 }
 if(path==='auth/recover/finish'&&method==='POST'){
  check(options.portfolio||options.localPreview,'Recuperación no configurada.',403);
  const a=s.users.find(x=>x.email===emailOf(b.email));const r=a?.reset;
  check(r&&r.verified&&r.expires>Date.now()&&await matches(String(b.reset_token??''),r.token),'La verificación ha vencido. Genera otro código.',401);
  const pass=String(b.password??'');check(pass.length>=PASSWORD_MIN&&pass.length<=PASSWORD_MAX,`Utiliza entre ${PASSWORD_MIN} y ${PASSWORD_MAX} caracteres.`);
  a.password=await hash(pass);delete a.reset;delete a.recovery;s.sessions=s.sessions.filter(x=>x.user_id!==a.id);return {token:null};
 }

 if(path==='address'&&method==='POST')return address(s,auth(),b);
 if(path==='points'){auth();return {entries:s.ledger.filter(x=>x.user_id===u.id).reverse(),balance:balance(s,u.id)};}
 if(path==='orders'){auth();return s.orders.filter(x=>x.user_id===u.id).reverse();}
 if(path==='checkout'&&method==='POST')return checkout(s,auth(),b,options.clock??new Date());
 if(p[0]==='orders'&&p[1]){auth();const o=s.orders.find(x=>x.id===p[1]&&x.user_id===u.id);check(o,'Pedido no encontrado.',404);if(p.length===2||p[2]==='sync')return o;fail('Operación no disponible.',409);}
 if(path==='contact'&&method==='POST'){check(clean(b.name)&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailOf(b.email))&&clean(b.subject)&&clean(b.message,4000).length>=10,'Completa los datos del mensaje.');s.messages.push({id:uuid(),name:clean(b.name),email:emailOf(b.email),subject:clean(b.subject),message:clean(b.message,4000),status:'new',version:1,created_at:now()});return {ok:true};}
 if(p[0]==='admin'){admin();if(path==='admin/overview')return {orders:s.orders,customers:s.users.filter(x=>x.role==='customer').length,low_stock:s.variants.filter(x=>active(x)&&x.stock<5).map(x=>({...x,products:{name:s.products.find(y=>y.id===x.product_id)?.name}})),issues:[],failed_emails:[],environment:'sandbox'};
 if(p[1]==='content'&&kinds.includes(p[2])){const k=p[2];if(method==='GET')return k==='products'?s[k].map(x=>({...x,variants:s.variants.filter(v=>v.product_id===x.id)})):s[k];if(method==='POST')return saveContent(s,u,k,b);if(method==='DELETE'){const r=s[k].find(x=>String(x.id)===p[3]);check(r&&!['settings','pages','messages'].includes(k),'No se puede eliminar.');if(['products','variants','categories','zones'].includes(k)){r.active=false;r.version++;}else s[k]=s[k].filter(x=>x!==r);audit(s,u,'archivar',`${k}/${p[3]}`);return {ok:true};}}
 if(path==='admin/customers')return s.users.map(x=>({...profile(x),email:x.email,created_at:x.created_at,balance:balance(s,x.id),wallets:{balance:balance(s,x.id)},profiles:profile(x)}));
 if(path==='admin/orders')return s.orders.slice().reverse();
 if(path==='admin/audit')return s.audit.slice().reverse();
 if(path==='admin/media')return s.media.map(({data,...m})=>m);
 if(path==='admin/upload'&&method==='POST'){check(imageOK(b.data)&&b.data.startsWith('data:')&&b.data.length<3e6,'Imagen inválida o demasiado grande.');let m=s.media.find(x=>x.data===b.data);if(!m){const id=uuid();m={id,url:'/media/'+id,data:b.data,alt:clean(b.name),width:b.width??0,height:b.height??0,bytes:Math.round(b.data.length*.75),created_at:now()};s.media.push(m);}return {url:m.url};}
 if(p[1]==='media'&&p[2]&&method==='DELETE'){const m=s.media.find(x=>x.id===p[2]);check(m,'Imagen no encontrada.');check(!JSON.stringify([s.products,s.banners,s.pages,s.settings,s.orders]).includes(m.url),'La imagen está en uso.');s.media=s.media.filter(x=>x!==m);return {ok:true};}
 if(p[1]==='orders'&&p[2]&&method==='POST'){const o=s.orders.find(x=>x.id===p[2]);check(o,'Pedido no encontrado.',404);if(p[3]==='status'){check(canTransition(o.status,b.status,o.delivery),'Transición no permitida.');o.status=b.status;const changedAt=(options.clock??new Date()).toISOString();if(b.status==='ready')o.ready_at=changedAt;if(b.status==='completed')o.completed_at=changedAt;}else if(p[3]==='refund'){check(['paid','preparing','ready','out_for_delivery','completed'].includes(o.status),'No se puede devolver este pedido.');const customer=s.users.find(x=>x.id===o.user_id);check(balance(s,customer.id)>=o.points_earned,'Los puntos de esta compra ya fueron utilizados.');record(s,customer,o.points_used,o.id,'refund','Devolución '+o.code);record(s,customer,-o.points_earned,o.id,'refund','Reversión '+o.code);if(b.restock)for(const i of o.items){const v=s.variants.find(x=>x.id===i.variant_id);if(v){v.stock+=i.quantity;v.version++;}}o.status='refunded';}else fail('Operación no disponible.');o.version++;audit(s,u,p[3],o.code);return o;}}
 fail('Ruta no encontrada.',404);
}
