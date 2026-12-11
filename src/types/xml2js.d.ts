declare module "xml2js" {
  export const processors: { stripPrefix(name: string): string };
  export function parseStringPromise(xml: string, options?: {
    explicitArray?: boolean;
    tagNameProcessors?: Array<(name: string) => string>;
  }): Promise<unknown>;
}
