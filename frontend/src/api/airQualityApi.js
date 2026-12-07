import axios from 'axios';

const BASE_URL = `${import.meta.env.VITE_API_URL || 'http://localhost:3000'}/api/airquality`;

const api = axios.create({
  baseURL: BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

export const getRecords = async (params = {}) => {
  const response = await api.get('/', { params });
  return response.data;
};

export const getRecordById = async (id) => {
  const response = await api.get(`/${id}`);
  return response.data;
};

export const createRecord = async (data) => {
  const response = await api.post('/', data);
  return response.data;
};

export const updateRecord = async (id, data) => {
  const response = await api.put(`/${id}`, data);
  return response.data;
};

export const deleteRecord = async (id) => {
  const response = await api.delete(`/${id}`);
  return response.data;
};