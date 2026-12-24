/** A photo gets a small picture. A PDF can't, so it keeps its name. */
export const showsAsPicture = (filename: string, type = '') => type !== 'application/pdf' && !/\.pdf$/i.test(filename);
