import { create } from 'zustand'

type ProjectContext = {
  owner: string | null
  projectId: string | null
  selectProject: (owner: string, projectId: string | null) => void
}

export const useProjectContext = create<ProjectContext>(set => ({
  owner: null,
  projectId: null,
  selectProject: (owner, projectId) => set({ owner, projectId })
}))
