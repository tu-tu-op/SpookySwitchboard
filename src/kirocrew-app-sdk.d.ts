declare module '@kirocrew/app-sdk' {
  export function useAppApi(): {
    get<T>(path: string, init?: RequestInit): Promise<T>
    post<T>(path: string, body: unknown): Promise<T>
  }
}
