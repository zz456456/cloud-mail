import http from '@/axios/index.js'

export function accountList(accountId, size, lastSort, keyword) {
    return http.get('/account/list', {params: {accountId, size, lastSort, keyword: keyword || undefined}});
}

export function accountAdd(email, token, batch = false) {
    return http.post('/account/add', {email, token}, {noMsg: batch})
}

export function accountBatchAdd(list, receiveLink) {
    return http.post('/account/batchAdd', {list, receiveLink})
}

export function accountSetName(accountId,name) {
    return http.put('/account/setName', {name,accountId})
}

export function accountDelete(accountId) {
    return http.delete('/account/delete', {params: {accountId}})
}

export function accountSetAllReceive(accountId) {
    return http.put('/account/setAllReceive', {accountId})
}

export function accountSetAsTop(accountId) {
    return http.put('/account/setAsTop', {accountId})
}
export function getReceiveLink(accountId) {
    return http.get('/account/receiveLink', {params: {accountId}})
}

export function createReceiveLink(accountId, mode) {
    return http.post('/account/receiveLink', {accountId, mode})
}

export function revokeReceiveLink(accountId) {
    return http.delete('/account/receiveLink', {params: {accountId}})
}
