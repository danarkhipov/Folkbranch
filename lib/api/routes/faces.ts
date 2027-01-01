import { facesInfo, facesStatus, removeFaces, saveFaces, scanFaces, testFaces } from '@/lib/faces/service'
import { type Route, route } from '../router'

export const faceRoutes: Route[] = [
  route('GET', 'faces/info', 'app.use', 'Whether faces can be found in the cloud, and where the photos go', () => facesInfo()),
  route('GET', 'faces', 'ai.manage', 'The cloud face setup, for the owner', ({ actor }) => facesStatus(actor)),
  route('PUT', 'faces', 'ai.manage', 'Connect a face service', async ({ actor, body }) => saveFaces(actor, await body())),
  route('DELETE', 'faces', 'ai.manage', 'Disconnect the face service', ({ actor }) => removeFaces(actor)),
  route('POST', 'faces/test', 'ai.manage', 'Try the face service with a blank picture', ({ actor }) => testFaces(actor)),
  route('POST', 'faces/scan', 'cloud.use', 'Find faces and recognise known people through the owner\'s face service', async ({ actor, body }) => scanFaces(actor, await body())),
]
