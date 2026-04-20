// 这个文件用于创建前端请求后端接口的 axios 实例。
import axios from 'axios'
import { getApiBaseUrl } from '../config/runtime'

export const apiClient = axios.create({
  baseURL: getApiBaseUrl(),
})
