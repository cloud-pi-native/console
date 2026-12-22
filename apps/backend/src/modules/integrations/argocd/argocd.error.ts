import { BadGatewayException } from '@nestjs/common'

// Upstream Argo CD failures: the 502 status is transient from the class hierarchy.
export class ArgocdError extends BadGatewayException {}
