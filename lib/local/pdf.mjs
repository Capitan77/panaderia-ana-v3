import {formatDeliveryWindow} from '../domain/rules.mjs';
import {money} from '../domain/money.mjs';
export const receiptStatuses={pending:'Pendiente de pago',paid:'Pago confirmado',preparing:'En preparación',ready:'Listo para recoger',out_for_delivery:'En camino',completed:'Entregado',cancelled:'Cancelado',refunded:'Reembolsado',review:'En revisión'};
const date=x=>new Date(x).toLocaleDateString('es-PE',{timeZone:'America/Lima'});
const time=x=>new Date(x).toLocaleTimeString('es-PE',{timeZone:'America/Lima',hour:'2-digit',minute:'2-digit'});
const textColor='#3a2418',muted='#79695a',lineColor='#e7dfd3',soft='#f8f3eb',cream='#f4eddf';
// Los pedidos conservan el tiempo estimado que estaba vigente al confirmarlos.
export function receiptTimingFields(o){
 const pickup=o.delivery==='pickup',rows=[['Fecha de compra',date(o.created_at)],['Hora del pedido',time(o.created_at)]];
 if(Number.isInteger(o.estimated_minutes)&&o.estimated_minutes>0){
  rows.push([pickup?'Preparación estimada':'Tiempo estimado de entrega',`${o.estimated_minutes} min`]);
  rows.push([pickup?'Listo aproximadamente a las':'Llegada estimada',`${date(o.scheduled_at)} · ${time(o.scheduled_at)}`]);
 }else if(o.scheduled_at){
  // Conserva los intervalos de los pedidos anteriores a esta actualización.
  rows.push([pickup?'Rango de recojo':'Rango de entrega',o.delivery_window_end?`${date(o.scheduled_at)} · ${formatDeliveryWindow({start:o.scheduled_at,end:o.delivery_window_end})}`:`${date(o.scheduled_at)} · ${time(o.scheduled_at)}`]);
 }
 if(o.ready_at&&pickup){rows.push(['Listo para recojo',`${date(o.ready_at)} · ${time(o.ready_at)}`]);rows.push(['Preparación real',`${Math.max(0,Math.round((new Date(o.ready_at)-new Date(o.created_at))/60000))} min`]);}
 if(o.completed_at){rows.push([pickup?'Recogido a las':'Entregado a las',`${date(o.completed_at)} · ${time(o.completed_at)}`]);if(!pickup)rows.push(['Tiempo real de entrega',`${Math.max(0,Math.round((new Date(o.completed_at)-new Date(o.created_at))/60000))} min`]);}
 return rows;
}
export function receiptFields(o){const [purchaseDate,purchaseTime,...estimates]=receiptTimingFields(o);return [['Código de pedido',o.code],['Cliente',o.customer_name],purchaseDate,purchaseTime,['Modalidad de entrega',o.delivery==='pickup'?'Recojo en tienda':'Delivery a domicilio'],...estimates,['Dirección',[o.address_snapshot?.street,o.address_snapshot?.number,o.address_snapshot?.district].filter(Boolean).join(' ')||'Recojo en tienda']];}
export function receiptItemAmount(o,i){return o.mode==='points'?`${i.unit_points*i.quantity} pts`:money(i.unit_cents*i.quantity);}
export function receiptMethod(o){return o.payment_method==='points'?'Puntos Bonus':o.payment_method==='test'?'Tarjeta de prueba (sin cobro real)':o.payment_method??'Pendiente';}
// Una única composición en coordenadas lógicas, independiente del dispositivo.
export function receiptLayout(o,measure=(s,size,bold)=>String(s).length*size*(bold?.57:.52)){
 const width=430,margin=25,ops=[];let y=0;
 const rect=(x,y,w,h,color)=>ops.push({kind:'rect',x,y,w,h,color});
 const line=(yy)=>ops.push({kind:'line',x:0,y:yy,w:width,color:lineColor});
 const text=(value,x,y,size=12,bold=false,color=textColor,align='left')=>ops.push({kind:'text',text:String(value??''),x,y,size,bold,color,align});
 function wrap(value,max,size=12,bold=false){const words=String(value??'').replace(/\s+/g,' ').trim().split(' '),lines=[];let l='';for(let word of words){if(measure(word,size,bold)>max){if(l){lines.push(l);l='';}let part='';for(const c of Array.from(word)){if(part&&measure(part+c,size,bold)>max){lines.push(part);part='';}part+=c;}word=part;}const next=l?l+' '+word:word;if(l&&measure(next,size,bold)>max){lines.push(l);l=word;}else l=next;}if(l||!lines.length)lines.push(l);return lines;}
 function paragraph(value,x,w,size=12,bold=false,color=textColor){for(const l of wrap(value,w,size,bold)){text(l,x,y+size,size,bold,color);y+=size+5;} }
 function pair(label,value,size=12,bold=false){const labelLines=wrap(label,142,size,bold),vals=wrap(value,width-margin*2-158,size,bold);labelLines.forEach((l,i)=>text(l,margin,y+size+i*(size+5),size,bold,bold?textColor:muted));vals.forEach((l,i)=>text(l,width-margin,y+size+i*(size+5),size,bold,textColor,'right'));y+=Math.max(labelLines.length,vals.length)*(size+5)+9;}
 ops.push({kind:'logo',x:(width-90)/2,y:18,w:90,h:100});y=139;line(y);y+=22;
 paragraph('Comprobante de pedido',margin,width-margin*2,16,true);y+=12;
 for(const [label,val] of receiptFields(o))pair(label,val,11);
 y+=9;rect(0,y,width,39,soft);line(y);text('Producto',margin,y+25,11,true);text('Cant.',width-151,y+25,11,true,textColor,'center');text(o.mode==='points'?'Puntos':'Importe',width-margin,y+25,11,true,textColor,'right');y+=39;line(y);
 for(const i of o.items){const ls=wrap(i.name,222,11);const h=Math.max(49,ls.length*16+22);ls.forEach((l,n)=>text(l,margin,y+20+n*16,11));text(i.quantity,width-151,y+20,11,false,textColor,'center');text(receiptItemAmount(o,i),width-margin,y+20,11,false,textColor,'right');y+=h;line(y);}
 y+=21;pair('Total en soles',money(o.total_cents),15,true);y+=4;
 if(o.delivery_cents>0)paragraph('Incluye delivery: '+money(o.delivery_cents),margin,width-margin*2,11);
 if(o.points_used>0)paragraph('Puntos utilizados: '+o.points_used,margin,width-margin*2,11);
 paragraph('Estado del pedido: '+(receiptStatuses[o.status]??o.status),margin,width-margin*2,11);
 paragraph('Método de pago: '+receiptMethod(o),margin,width-margin*2,11);
 paragraph('¡Gracias por tu compra!',margin,width-margin*2,11);y+=18;
 const pointStart=y;y+=15;pair('Puntos obtenidos','+'+(o.paid_at&&!['review','refunded'].includes(o.status)?o.points_earned:0),12,true);if(o.points_balance_after!==null&&o.points_balance_after!==undefined)pair('Saldo al confirmar',o.points_balance_after+' puntos',12,true);y+=5;ops.splice(ops.findIndex(op=>op.y>=pointStart),0,{kind:'rect',x:0,y:pointStart,w:width,h:y-pointStart,color:cream});
 y+=12;paragraph('Comprobante de pedido. No sustituye una boleta o factura tributaria.',margin,width-margin*2,10,false,muted);y+=13;
 return {width,height:Math.ceil(y),ops};
}
function canvasFont(size,bold){return `${bold?'bold':'normal'} ${size}px Arial, Helvetica, sans-serif`;}
export async function renderReceiptCanvas(canvas,o,logoUrl){
 const ctx=canvas.getContext('2d');if(!ctx)throw new Error('No se puede dibujar el comprobante.');
 const layout=receiptLayout(o,(s,size,bold)=>{ctx.font=canvasFont(size,bold);return ctx.measureText(s).width;});
 // El límite evita superar la memoria gráfica de Safari en pedidos muy extensos.
 const scale=Math.min(3,Math.sqrt(10000000/(layout.width*layout.height)),8192/layout.height);
 canvas.width=Math.ceil(layout.width*scale);canvas.height=Math.ceil(layout.height*scale);canvas.style.aspectRatio=`${layout.width} / ${layout.height}`;ctx.setTransform(canvas.width/layout.width,0,0,canvas.height/layout.height,0,0);
 let logo=null;if(logoUrl){logo=new Image();logo.src=logoUrl;try{await logo.decode();}catch{logo=null;}}
 ctx.fillStyle='#ffffff';ctx.fillRect(0,0,layout.width,layout.height);
 for(const op of layout.ops){if(op.kind==='rect'){ctx.fillStyle=op.color;ctx.fillRect(op.x,op.y,op.w,op.h);}else if(op.kind==='line'){ctx.strokeStyle=op.color;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,op.y+.5);ctx.lineTo(op.w,op.y+.5);ctx.stroke();}else if(op.kind==='text'){ctx.font=canvasFont(op.size,op.bold);ctx.textAlign=op.align;ctx.textBaseline='alphabetic';ctx.fillStyle=op.color;ctx.fillText(op.text,op.x,op.y);}else if(op.kind==='logo'){if(logo){const r=Math.min(op.w/logo.naturalWidth,op.h/logo.naturalHeight),w=logo.naturalWidth*r,h=logo.naturalHeight*r;ctx.drawImage(logo,op.x+(op.w-w)/2,op.y+(op.h-h)/2,w,h);}else{ctx.font=canvasFont(20,true);ctx.textAlign='center';ctx.fillStyle=textColor;ctx.fillText('Panadería Ana',layout.width/2,78);}}}
 ctx.strokeStyle='#d9d0c5';ctx.lineWidth=1;ctx.strokeRect(.5,.5,layout.width-1,layout.height-1);
 return layout;
}
const enc=new TextEncoder();
function packPdf(objects){const chunks=[],offsets=[0];let length=0;const push=v=>{const bytes=typeof v==='string'?enc.encode(v):v;chunks.push(bytes);length+=bytes.length;};push('%PDF-1.4\n');objects.forEach((body,i)=>{offsets.push(length);push(`${i+1} 0 obj\n`);if(Array.isArray(body))body.forEach(push);else push(body);push('\nendobj\n');});const start=length;push(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`+offsets.slice(1).map(x=>`${String(x).padStart(10,'0')} 00000 n \n`).join('')+`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);const result=new Uint8Array(length);let at=0;for(const c of chunks){result.set(c,at);at+=c.length;}return result;}
function stream(dict,bytes){return [`<< ${dict} /Length ${bytes.length} >>\nstream\n`,bytes,'\nendstream'];}
// Exporta exactamente los píxeles del comprobante mostrado, sin capturar el resto de la página.
export async function receiptCanvasPdf(canvas){
 const w=canvas.width,h=canvas.height;if(!w||!h)throw new Error('El comprobante todavía se está preparando.');
 let bytes,filter='';const rgba=canvas.getContext('2d').getImageData(0,0,w,h).data;const rgb=new Uint8Array(w*h*3);for(let i=0,j=0;i<rgba.length;i+=4,j+=3){rgb[j]=rgba[i];rgb[j+1]=rgba[i+1];rgb[j+2]=rgba[i+2];}
 if(typeof CompressionStream!=='undefined'){bytes=new Uint8Array(await new Response(new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());filter='/Filter /FlateDecode';}else{bytes=rgb;}
 const pw=322.5,ph=pw*h/w;const drawing=enc.encode(`q ${pw} 0 0 ${ph.toFixed(4)} 0 0 cm /Receipt Do Q`);
 return packPdf(['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>',`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph.toFixed(4)}] /Resources << /XObject << /Receipt 4 0 R >> >> /Contents 5 0 R >>`,stream(`/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 ${filter}`,bytes),stream('',drawing)]);
}
// API local alternativa: composición vectorial del mismo modelo (la web exporta el lienzo exacto).
export function receiptPdf(o,logoJpeg=null,logoWidth=1,logoHeight=1){const layout=receiptLayout(o),scale=.75,W=layout.width*scale,H=layout.height*scale;const rgb=c=>[1,3,5].map(i=>(parseInt(c.slice(i,i+2),16)/255).toFixed(4)).join(' ');const yy=y=>(H-y*scale).toFixed(3);const xx=x=>(x*scale).toFixed(3);const safe=s=>Array.from(String(s).replace(/–/g,'-').replace(/·/g,'-').replace(/\u00a0/g,' ')).map(c=>c.charCodeAt(0)<=255?c:'?').join('').replace(/[\\()]/g,'\\$&');let content='';for(const op of layout.ops){if(op.kind==='rect')content+=`${rgb(op.color)} rg ${xx(op.x)} ${yy(op.y+op.h)} ${xx(op.w)} ${xx(op.h)} re f\n`;else if(op.kind==='line')content+=`${rgb(op.color)} RG .75 w 0 ${yy(op.y)} m ${W} ${yy(op.y)} l S\n`;else if(op.kind==='text'){let x=op.x;if(op.align==='right')x-=op.text.length*op.size*(op.bold?.57:.52);if(op.align==='center')x-=op.text.length*op.size*(op.bold?.57:.52)/2;content+=`${rgb(op.color)} rg BT /${op.bold?'F2':'F1'} ${xx(op.size)} Tf 1 0 0 1 ${xx(x)} ${yy(op.y)} Tm (${safe(op.text)}) Tj ET\n`;}else if(op.kind==='logo'){if(logoJpeg){const f=Math.min(op.w/logoWidth,op.h/logoHeight),w=logoWidth*f,h=logoHeight*f;content+=`q ${xx(w)} 0 0 ${xx(h)} ${xx(op.x+(op.w-w)/2)} ${yy(op.y+(op.h+h)/2)} cm /Logo Do Q\n`;}else content+=`BT /F2 14 Tf 115 ${yy(78)} Td (Panaderia Ana) Tj ET\n`;}}
 const textBytes=Uint8Array.from(content,c=>c.charCodeAt(0));const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>',`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> ${logoJpeg?'/XObject << /Logo 7 0 R >>':''} >> /Contents 6 0 R >>`,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',stream('',textBytes)];if(logoJpeg)objects.push(stream(`/Type /XObject /Subtype /Image /Width ${logoWidth} /Height ${logoHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`,logoJpeg));return packPdf(objects);}
