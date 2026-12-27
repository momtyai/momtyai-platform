// Internal readiness only. No provider calls, credentials, or dispatch.
export const linkProjection = `s.id,s.name,s.state,s.seller_contact,
  (SELECT COUNT(*) FROM seller_agreements a WHERE a.seller_id=s.id AND a.signed_at IS NOT NULL AND a.withdrawn_at IS NULL) AS signed,
  (SELECT COUNT(*) FROM seller_agreements a WHERE a.seller_id=s.id AND a.signed_at IS NULL AND a.withdrawn_at IS NULL) AS pending,
  (SELECT COUNT(*) FROM seller_agreements a WHERE a.seller_id=s.id) AS agreements,
  (SELECT COUNT(*) FROM marketplace_audit a WHERE a.target=s.id AND a.kind IN ('seller','seller_delivery_profile')) AS profile_revision,
  l.state AS link_state,l.sender_id,l.scope_hash,l.revision,l.updated_at,l.updated_by,
  (SELECT a.note FROM marketplace_audit a WHERE a.id='seller-delivery-pickup:' || s.id || ':' ||
    CAST(CASE WHEN l.state='verified' THEN l.revision WHEN l.state='operational_approved' THEN l.revision-1 ELSE 0 END AS TEXT)
    AND a.kind='seller_delivery_pickup_activation') AS pickup_evidence`;
export const linkJoin = 'FROM sellers s LEFT JOIN seller_delivery_links l ON l.seller_id=s.id';
export async function linkView(row) {
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([
    row.id,row.name,row.seller_contact,Number(row.signed),Number(row.pending),Number(row.agreements),Number(row.profile_revision)
  ]))))).map(n=>n.toString(16).padStart(2,'0')).join('');
  const eligible=row.state==='approved'&&Number(row.signed)>0&&Number(row.pending)===0;
  let proof,contact;
  try {proof=JSON.parse(row.pickup_evidence||'null');contact=JSON.parse(row.seller_contact||'null');}catch{}
  const pickup_active=Boolean(eligible&&row.scope_hash===hash&&['verified','operational_approved'].includes(row.link_state)&&
    proof?.scope===hash&&proof?.senderId===row.sender_id&&proof?.providerPickupActive===true&&
    typeof proof?.reference==='string'&&proof.reference.length>=3);
  // Historical staff-only sender verification is not evidence that Joud activated
  // this exact pickup address. Fail closed; require current external acceptance.
  const state=!eligible?'unlinked':!row.link_state?'pending_setup':row.scope_hash!==hash||
    (['verified','operational_approved'].includes(row.link_state)&&!pickup_active)?'pending_verification':row.link_state;
  return {id:row.id,name:row.name,eligible,state,revision:row.revision??0,sender_id:row.sender_id??null,
    updated_at:row.updated_at??null,updated_by:row.updated_by??null,hash,pickup_active,
    pickup:contact?{governorate:contact.governorate,city:contact.city,address:contact.address,alternate:contact.pickup}:null,
    dispatch_enabled:false};
}
export const transitions={
  pending_setup:['pending_verification'],pending_verification:['verified','suspended'],
  verified:['operational_approved','suspended','pending_verification'],
  operational_approved:['suspended','pending_verification'],suspended:['pending_verification']
};
