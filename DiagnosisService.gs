// Evidence persistence remains delegated to the existing reviewed frontend diagnosis engine.
function saveDiagnosisEvidence(payload){
  const actor=requireAuth_(payload);
  if(!payload.sessionId || !payload.diagnosis) throw new Error('sessionId dan diagnosis wajib diisi.');
  const snap=getSessionSnapshot({sessionId:payload.sessionId,authToken:payload.authToken||payload.token});
  if(snap && snap.ownerUserId && snap.ownerUserId!==actor.id) throw new Error('Sesi ini bukan milik akun yang sedang masuk.');
  const next=snap||{sessionId:payload.sessionId};
  next.diagnosis=payload.diagnosis;
  next.authToken=payload.authToken||payload.token;
  return saveSessionSnapshot(next);
}
