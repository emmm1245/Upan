// 这个文件用于定义 PDF 阅读助手工具共享的解析页面类型。
export type MineruPage = {
  page: number
  content: string
}

export type MineruPagesJson = {
  bookId: string
  pageCount: number
  pages: MineruPage[]
}

export type ReadAgentOutlineNode = {
  label: string
  pageNumber: number | null
  children: ReadAgentOutlineNode[]
}
