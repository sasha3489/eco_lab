import axios from 'axios';

// Адреса сервера береться зі змінної середовища (файл frontend/.env), а не з коду
const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

const api = axios.create({ baseURL: `${API_URL}/api/stations` });

// Сервер відповідає { success, data }, тому повертаємо data.data
const unwrap = (response) => response.data.data;

export const getStations = async () => unwrap(await api.get('/'));

export const getAnnual = async (stationId, year) =>
  unwrap(await api.get(`/${stationId}/annual`, { params: { year } }));

export const getDaily = async (stationId, year, pollutant) =>
  unwrap(await api.get(`/${stationId}/daily`, { params: { year, pollutant } }));

export const getAqi = async (stationId, at) =>
  unwrap(await api.get(`/${stationId}/aqi`, { params: at ? { at } : {} }));

// Текст помилки з відповіді сервера, якщо він є
export const errorMessage = (err) => err.response?.data?.error ?? err.message;
