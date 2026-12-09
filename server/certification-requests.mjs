export const certificationRequestAction = 'certification.update_requested';

export function certificationRequestDetail(input) {
  const certification = typeof input?.certification === 'string' ? input.certification.trim() : '';
  const note = typeof input?.note === 'string' ? input.note.trim() : '';
  if (certification.length < 2 || certification.length > 100 || note.length > 240 ||
      (input?.note !== undefined && typeof input.note !== 'string')) {
    throw Object.assign(new Error('Enter a certification name or code and keep the note within 240 characters.'), {
      status: 400, code: 'invalid_certification_request',
    });
  }
  return { certification, ...(note && { note }) };
}
