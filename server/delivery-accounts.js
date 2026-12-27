// Internal readiness only. No provider calls, credentials, or dispatch.
export const linkProjection = `s.id,s.name,s.state,s.seller_contact,
  (SELECT COUNT(*) FROM seller_agreements a WHERE a.seller_id=s.id AND a.signed_at IS NOT NULL AND a.withdrawn_at IS NULL) AS signed,
  (SELECT COUNT(*) FROM seller_agreements a WHERE a.seller_id=s.id AND a.signed_at IS NULL AND a.withdrawn_at IS NULL) AS pending,
  (SELECT COUNT(*) FROM seller_agreements a WHERE a.seller_id=s.id) AS agreements,
  (SELECT COUNT(*) FROM marketplace_audit a WHERE a.target=s.id AND a.kind IN ('seller','seller_delivery_profile')) AS profile_revision,
  l.state AS link_state,l.sender_id,l.scope_hash,l.revision,l.updated_at,l.updated_by`;
export const linkJoin = 'FROM sellers s LEFT JOIN seller_delivery_links l ON l.seller_id=s.id';
export async function linkView(row) {
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([
    row.id,row.name,row.seller_contact,Number(row.signed),Number(row.pending),Number(row.agreements),Number(row.profile_revision)
  ]))))).map(n=>n.toString(16).padStart(2,'0')).join('');
  const eligible=row.state==='approved'&&Number(row.signed)>0&&Number(row.pending)===0;
  const state=!eligible?'unlinked':!row.link_state?'pending_setup':row.scope_hash!==hash?'pending_verification':row.link_state;
  return {id:row.id,name:row.name,eligible,state,revision:row.revision??0,sender_id:row.sender_id??null,
    updated_at:row.updated_at??null,updated_by:row.updated_by??null,hash,dispatch_enabled:false};
}
export const transitions={
  pending_setup:['pending_verification'],pending_verification:['verified','suspended'],
  verified:['operational_approved','suspended','pending_verification'],
  operational_approved:['suspended','pending_verification'],suspended:['pending_verification']
};
