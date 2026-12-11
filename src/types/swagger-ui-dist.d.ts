declare module "swagger-ui-dist/swagger-ui-bundle.js" {
  export default function SwaggerUI(options: {
    domNode: HTMLElement; url: string; supportedSubmitMethods: string[];
    validatorUrl: null; persistAuthorization: boolean; queryConfigEnabled: boolean;
  }): unknown;
}
