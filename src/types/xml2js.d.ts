declare module "xml2js" {
  export function parseStringPromise(xml: string, options?: { explicitArray?: boolean }): Promise<unknown>;
}
