export type ExportJob = {
  id: string
  documentId: string
  documentRevision: number
  status: 'pending' | 'processing' | 'completed' | 'failed'
  attempts: number
  queuePosition: number | null
  createdAt: string
  updatedAt: string
  startedAt: string | null
  completedAt: string | null
  errorCode: string | null
  errorMessage: string | null
  downloadAvailable: boolean
}
