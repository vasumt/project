from flask import Flask, request, render_template, jsonify
from flask_cors import CORS
import json
import time
from hashlib import sha256
from uuid import uuid4
from collections import defaultdict


app = Flask(__name__)
CORS(app)


# ------------------------
# Blockchain Components
# ------------------------
class Block:
    def __init__(self, index, timestamp, transactions, previous_hash, nonce=0):
        self.index = index
        self.timestamp = timestamp
        self.transactions = transactions
        self.previous_hash = previous_hash
        self.nonce = nonce
        self.hash = self.compute_hash()

    def compute_hash(self):
        block_string = json.dumps({
            "index": self.index,
            "timestamp": self.timestamp,
            "transactions": self.transactions,
            "previous_hash": self.previous_hash,
            "nonce": self.nonce
        }, sort_keys=True)
        return sha256(block_string.encode()).hexdigest()


class Blockchain:
    def __init__(self):
        self.chain = []
        self.current_transactions = []
        self.difficulty = 3
        self.reward = 10.0
        self.balances = defaultdict(float)
        self.create_genesis_block()

        # Additional stats for mining
        self.last_mining_time = 0
        self.mining_attempts = 0

    def create_genesis_block(self):
        genesis_block = Block(0, time.time(), [], "0")
        self.chain.append(genesis_block)

    def get_last_block(self):
        return self.chain[-1]

    def add_transaction(self, sender, recipient, amount, fee=0.0):
        amount = float(amount)
        fee = float(fee)
        total = amount + fee
        if sender != "MINER" and self.balances[sender] < total:
            return False
        self.current_transactions.append({
            'sender': sender,
            'recipient': recipient,
            'amount': amount,
            'fee': fee,
            'timestamp': time.time()
        })
        if sender != "MINER":
            self.balances[sender] -= total
        self.balances[recipient] += amount
        return True

    def proof_of_work(self, block):
        block.nonce = 0
        block.hash = block.compute_hash()
        while not block.hash.startswith('0' * self.difficulty):
            block.nonce += 1
            block.hash = block.compute_hash()
        return block.hash

    def mine_block(self, miner):
        if not self.current_transactions:
            return None
        start = time.time()
        total_fees = sum(txn.get('fee', 0.0) for txn in self.current_transactions)
        # Reward + fees to miner
        self.add_transaction("MINER", miner, self.reward + total_fees, fee=0)
        last_block = self.get_last_block()
        new_block = Block(
            index=last_block.index + 1,
            timestamp=time.time(),
            transactions=self.current_transactions[:],
            previous_hash=last_block.hash
        )
        new_block.hash = self.proof_of_work(new_block)
        self.chain.append(new_block)
        self.current_transactions = []
        end = time.time()
        self.last_mining_time = end - start
        self.mining_attempts += new_block.nonce
        return new_block

    def is_valid_chain(self):
        for i in range(1, len(self.chain)):
            prev = self.chain[i - 1]
            curr = self.chain[i]
            if curr.previous_hash != prev.hash:
                return False
            if curr.hash != curr.compute_hash():
                return False
            if not curr.hash.startswith('0' * self.difficulty):
                return False
        return True

    def to_dict(self):
        blocks = []
        for block in self.chain:
            b = block.__dict__.copy()
            b['timestamp'] = time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(b['timestamp']))
            b['hash_preview'] = b['hash'][:12] + "..."
            blocks.append(b)
        return blocks

    def get_transaction_history(self):
        history = []
        # Confirmed transactions
        for block in self.chain:
            for txn in block.transactions:
                txn_copy = txn.copy()
                txn_copy['block'] = block.index
                txn_copy['timestamp'] = time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(txn_copy['timestamp']))
                history.append(txn_copy)
        # Pending transactions (mempool)
        for txn in self.current_transactions:
            txn_copy = txn.copy()
            txn_copy['block'] = None
            txn_copy['timestamp'] = time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(txn_copy['timestamp']))
            history.append(txn_copy)
        return history

    def get_block(self, idx):
        if 0 <= idx < len(self.chain):
            block = self.chain[idx].__dict__.copy()
            block['timestamp'] = time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(block['timestamp']))
            block['hash_preview'] = block['hash'][:12] + "..."
            return block
        else:
            return None


def create_blockchain_instance():
    blockchain_instance = Blockchain()
    blockchain_instance.balances['john'] = 100.0
    blockchain_instance.balances['emma'] = 100.0
    blockchain_instance.balances['mike'] = 100.0
    blockchain_instance.balances['ang'] = 100.0
    return blockchain_instance


blockchain = create_blockchain_instance()
node_id = str(uuid4()).replace('-', '')


# Flask routes


@app.route('/')
def index():
    return render_template('index.html', balances=blockchain.balances)


@app.route('/send', methods=['POST'])
def send():
    sender = request.form.get('sender', '').strip()
    recipient = request.form.get('recipient', '').strip()
    amount_str = request.form.get('amount', '').strip()
    fee_str = request.form.get('fee', '0').strip()

    try:
        amount = float(amount_str)
        if amount <= 0:
            return jsonify({'success': False, 'message': 'Amount must be positive'}), 400
    except ValueError:
        return jsonify({'success': False, 'message': 'Invalid amount value'}), 400

    try:
        fee = float(fee_str) if fee_str else 0.0
        if fee < 0:
            return jsonify({'success': False, 'message': 'Fee cannot be negative'}), 400
    except ValueError:
        return jsonify({'success': False, 'message': 'Invalid fee value'}), 400

    if not sender or not recipient:
        return jsonify({'success': False, 'message': 'Sender and recipient addresses are required'}), 400

    success = blockchain.add_transaction(sender, recipient, amount, fee)
    if not success:
        return jsonify({'success': False, 'message': 'Insufficient funds!'}), 400

    return jsonify({'success': True, 'message': 'Transaction added to pending'})


@app.route('/mine', methods=['POST'])
def mine():
    miner = request.form.get('miner', '').strip()
    if not miner:
        return jsonify({'success': False, 'message': 'Miner address required'}), 400

    new_block = blockchain.mine_block(miner)
    if not new_block:
        return jsonify({'success': False, 'message': 'Nothing to mine!'}), 200

    return jsonify({'success': True, 'message': 'Block mined successfully', 'block_index': new_block.index})


@app.route('/chain')
def get_chain():
    return jsonify(blockchain.to_dict())


@app.route('/block/<int:index>')
def get_block(index):
    block = blockchain.get_block(index)
    if not block:
        return jsonify({'error': 'Block not found'}), 404
    return jsonify(block)


@app.route('/balances')
def get_balances():
    return jsonify({k: round(v, 2) for k, v in blockchain.balances.items()})


@app.route('/transactions')
def get_transactions():
    return jsonify(blockchain.get_transaction_history())


@app.route('/transactions/confirmed')
def get_confirmed_transactions():
    confirmed = []
    for block in blockchain.chain:
        for txn in block.transactions:
            txn_copy = txn.copy()
            txn_copy['block'] = block.index
            txn_copy['timestamp'] = time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(txn_copy['timestamp']))
            confirmed.append(txn_copy)
    return jsonify(confirmed)


@app.route('/wallet/new')
def new_wallet():
    address = str(uuid4()).replace('-', '')
    if address not in blockchain.balances:
        blockchain.balances[address] = 100.0
    return jsonify({'address': address})


@app.route('/wallet/faucet', methods=['POST'])
def faucet():
    data = request.get_json()
    address = data.get('address')
    if not address:
        return jsonify({'success': False, 'message': 'No address provided'}), 400
    if blockchain.balances[address] == 0.0:
        blockchain.balances[address] += 20.0
        return jsonify({'success': True, 'message': 'Faucet claimed; 20 coins added', 'balance': blockchain.balances[address]})
    else:
        return jsonify({'success': False, 'message': 'Faucet already claimed or balance not zero'}), 400


@app.route('/validity')
def validity():
    valid = blockchain.is_valid_chain()
    msg = 'Blockchain is VALID' if valid else 'Blockchain is INVALID'
    return jsonify({'valid': valid, 'message': msg})


@app.route('/config', methods=['GET', 'POST'])
def config():
    if request.method == 'GET':
        return jsonify({'difficulty': blockchain.difficulty, 'reward': blockchain.reward})
    data = request.get_json() or {}
    if 'difficulty' in data:
        blockchain.difficulty = int(data['difficulty'])
    if 'reward' in data:
        blockchain.reward = float(data['reward'])
    return jsonify({'success': True, 'message': 'Config updated', 'difficulty': blockchain.difficulty, 'reward': blockchain.reward})


@app.route('/reset', methods=['POST'])
def reset_blockchain():
    global blockchain
    blockchain = create_blockchain_instance()
    return jsonify({'success': True, 'message': 'Blockchain and balances reset to initial state'})


@app.route('/wallets')
def wallets():
    return jsonify([{'address': a, 'balance': round(b, 2)} for a, b in blockchain.balances.items()])


@app.route('/transactions/<string:wallet>')
def transactions_for_wallet(wallet):
    wallet = wallet.strip().lower()
    history = []
    for block in blockchain.chain:
        for txn in block.transactions:
            if txn['sender'].lower() == wallet or txn['recipient'].lower() == wallet:
                txn_copy = txn.copy()
                txn_copy['block'] = block.index
                txn_copy['timestamp'] = time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(txn_copy['timestamp']))
                history.append(txn_copy)
    for txn in blockchain.current_transactions:
        if txn['sender'].lower() == wallet or txn['recipient'].lower() == wallet:
            txn_copy = txn.copy()
            txn_copy['block'] = None
            txn_copy['timestamp'] = time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(txn_copy['timestamp']))
            history.append(txn_copy)
    return jsonify(history)


@app.route('/mempool')
def mempool():
    txns = sorted(blockchain.current_transactions, key=lambda x: x.get('fee', 0), reverse=True)
    for txn in txns:
        txn['timestamp'] = time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(txn['timestamp']))
    return jsonify(txns)


@app.route('/mining_stats')
def mining_stats():
    avg_nonce = blockchain.mining_attempts / max(len(blockchain.chain) - 1, 1)
    return jsonify({
        'last_mining_time': round(blockchain.last_mining_time, 3),
        'avg_nonce': int(avg_nonce),
        'difficulty': blockchain.difficulty,
        'reward': blockchain.reward
    })


@app.route('/transactions/search')
def transactions_search():
    sender = request.args.get('sender')
    recipient = request.args.get('recipient')

    if sender:
        sender = sender.strip().lower()
    if recipient:
        recipient = recipient.strip().lower()

    try:
        min_amount_arg = request.args.get('min_amount', '')
        min_amount = float(min_amount_arg) if min_amount_arg.strip() else 0.0
    except (ValueError, TypeError):
        min_amount = 0.0

    try:
        max_amount_arg = request.args.get('max_amount', '')
        max_amount = float(max_amount_arg) if max_amount_arg.strip() else float('inf')
    except (ValueError, TypeError):
        max_amount = float('inf')

    filtered = []
    for block in blockchain.chain:
        for txn in block.transactions:
            txn_sender = txn['sender'].lower()
            txn_recipient = txn['recipient'].lower()

            # Exact matching for sender and recipient
            if sender and sender != txn_sender:
                continue
            if recipient and recipient != txn_recipient:
                continue

            if not (min_amount <= txn['amount'] <= max_amount):
                continue

            txn_copy = txn.copy()
            txn_copy['block'] = block.index
            txn_copy['timestamp'] = time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(txn_copy['timestamp']))
            filtered.append(txn_copy)

    return jsonify(filtered)


if __name__ == "__main__":
    app.run(debug=True)
